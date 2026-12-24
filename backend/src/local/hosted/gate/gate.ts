export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The access gate of the hosted test site (ARCH-hosted-test §4, as amended by D-87): a user name and a password, then a signed cookie
// that lasts one hour from sign-in. Routes (the sign-in page itself is a static file the server serves; this module has only the API):
//   POST /access/sign-in   {username, password}  204 + cookie | 401 {error:"invalid"} | 429 {error:"tooMany", retryAfterSeconds}
//   GET  /access/session   200 {signedIn:true, username, expiresAt} | 401 {signedIn:false}
//   POST /access/sign-out  204 + the cookie cleared
// The password, the typed text, the cookie value, the hash and the client address are never logged.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_PASSWORD_LENGTH, dummyHash, verifyPassword, type Account } from './accounts.ts';

export const COOKIE_NAME = '__Host-intake-access';
const MAX_BODY_BYTES = 2048;
const CLIENT_WINDOW_MS = 15 * 60_000;
const CLIENT_MAX_WRONG = 5;
const USER_WINDOW_MS = 15 * 60_000;
const USER_MAX_WRONG = 5;
const SITE_WINDOW_MS = 60 * 60_000;
const SITE_MAX_WRONG = 30;
const MAX_TRACKED_KEYS = 10_000;
/** What a try is told to wait when the limit is reached only because other tries are still being checked: a check takes well under a second. */
const STILL_CHECKING_WAIT_SECONDS = 2;

/** A gate event for the request log. No free text: the user name appears only when it names an existing account. */
export interface GateEvent {
  level: 'info';
  kind: 'accessGate';
  outcome: 'signedIn' | 'failed' | 'limited' | 'signedOut';
  user?: string;
}

export interface GateOptions {
  users: ReadonlyMap<string, Account>;
  /** Signs the cookie. At least 32 characters (checked by the settings). */
  secret: string;
  /** How long a session lasts, counted from sign-in. */
  sessionMinutes: number;
  /** Epoch milliseconds. Injected so tests can move time. */
  now: () => number;
  log: (event: GateEvent) => void;
  /** Test seam: the password check. */
  verify?: (password: string, stored: string) => Promise<boolean>;
}

export interface Session {
  username: string;
  expiresAt: Date;
}

export interface AccessGate {
  /** Answers the three `/access/*` routes; returns false for any other path. */
  handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean>;
  /** The valid session of a request, or null. */
  sessionOf(req: IncomingMessage): Session | null;
}

/** Wrong tries inside a window, per key. At most `MAX_TRACKED_KEYS` keys; the oldest is dropped first. */
class AttemptWindow {
  readonly #byKey = new Map<string, number[]>();
  /** Tries counted but whose password check has not ended yet. They are also in `#byKey`; a correct one is taken back, a wrong one stays. */
  readonly #pending = new Map<string, number[]>();
  constructor(
    private readonly windowMs: number,
    private readonly max: number,
  ) {}

  #recent(key: string, now: number): number[] {
    const kept = (this.#byKey.get(key) ?? []).filter((t) => t > now - this.windowMs);
    if (kept.length === 0) this.#byKey.delete(key);
    else this.#byKey.set(key, kept);
    return kept;
  }

  /**
   * Seconds until one more try is allowed, or 0 when it is allowed now. When the limit is reached only because other tries are still
   * being checked (they may turn out correct and be taken back), the wait is short; once the wrong ones are counted it is the long one.
   */
  waitSeconds(key: string, now: number): number {
    const recent = this.#recent(key, now);
    if (recent.length < this.max) return 0;
    const settled = [...recent];
    for (const t of this.#pending.get(key) ?? []) {
      const i = settled.indexOf(t);
      if (i >= 0) settled.splice(i, 1);
    }
    if (settled.length < this.max) return STILL_CHECKING_WAIT_SECONDS;
    const frees = (recent[recent.length - this.max] as number) + this.windowMs;
    return Math.max(1, Math.ceil((frees - now) / 1000));
  }

  #unpend(key: string, at: number): void {
    const pending = this.#pending.get(key);
    const i = pending === undefined ? -1 : pending.indexOf(at);
    if (pending === undefined || i < 0) return;
    pending.splice(i, 1);
    if (pending.length === 0) this.#pending.delete(key);
  }

  /** The check of the try recorded at `at` ended wrong: it stays counted, and no longer counts as "still being checked". */
  confirm(key: string, at: number): void {
    this.#unpend(key, at);
  }

  /** Takes back one try recorded at `at` (a reserved try that turned out to be a correct sign-in). */
  release(key: string, at: number): void {
    this.#unpend(key, at);
    const recent = this.#byKey.get(key);
    const i = recent === undefined ? -1 : recent.indexOf(at);
    if (recent === undefined || i < 0) return;
    recent.splice(i, 1);
    if (recent.length === 0) this.#byKey.delete(key);
  }

  record(key: string, now: number): void {
    const recent = this.#recent(key, now);
    recent.push(now);
    this.#byKey.delete(key);
    this.#byKey.set(key, recent);
    this.#pending.set(key, [...(this.#pending.get(key) ?? []), now]);
    while (this.#byKey.size > MAX_TRACKED_KEYS) {
      const oldest = this.#byKey.keys().next().value;
      if (oldest === undefined) break;
      this.#byKey.delete(oldest);
      this.#pending.delete(oldest);
    }
  }
}

function json(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra });
  res.end(JSON.stringify(body));
}

function empty(res: ServerResponse, status: number, extra: Record<string, string | string[]> = {}): void {
  res.writeHead(status, { 'cache-control': 'no-store', ...extra });
  res.end();
}

function readSmallBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      // Too large: keep nothing more; the answer closes the connection.
      if (size > MAX_BODY_BYTES) resolve(null);
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
}

function cookieValue(req: IncomingMessage): string | null {
  const header = req.headers.cookie;
  if (typeof header !== 'string') return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === COOKIE_NAME) return part.slice(eq + 1).trim();
  }
  return null;
}

/** The address of the client, for limiting only (never logged): X-Real-IP, else the first X-Forwarded-For entry, else the socket. */
function clientOf(req: IncomingMessage): string {
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real.trim() !== '') return real.trim().slice(0, 64);
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  if (first !== undefined && first !== '') return first.slice(0, 64);
  return req.socket.remoteAddress ?? 'unknown';
}

export function createAccessGate(options: GateOptions): AccessGate {
  const { users, secret, now, log } = options;
  const verify = options.verify ?? verifyPassword;
  const lifetimeSeconds = options.sessionMinutes * 60;
  const perClient = new AttemptWindow(CLIENT_WINDOW_MS, CLIENT_MAX_WRONG);
  const perUser = new AttemptWindow(USER_WINDOW_MS, USER_MAX_WRONG);
  const site = new AttemptWindow(SITE_WINDOW_MS, SITE_MAX_WRONG);

  const mac = (text: string): Buffer => createHmac('sha256', secret).update(text).digest();
  /** Ties a cookie to the account's current hash: a new password or a removed account ends the session. */
  const accountTag = (account: Account): string => mac(`acct:${account.username}:${account.stored}`).toString('hex').slice(0, 16);
  const sign = (body: string): string => mac(body).toString('base64url');

  const cookieFor = (account: Account, nowMs: number): string => {
    const expires = Math.floor(nowMs / 1000) + lifetimeSeconds;
    const body = `v1.${Buffer.from(account.username).toString('base64url')}.${expires}.${accountTag(account)}`;
    return `${body}.${sign(body)}`;
  };

  const sessionOf = (req: IncomingMessage): Session | null => {
    const value = cookieValue(req);
    if (value === null || value.length > 400) return null;
    const parts = value.split('.');
    if (parts.length !== 5 || parts[0] !== 'v1') return null;
    const [version, userPart, expiresPart, tag, signature] = parts as [string, string, string, string, string];
    const given = Buffer.from(signature, 'base64url');
    const wanted = Buffer.from(sign(`${version}.${userPart}.${expiresPart}.${tag}`), 'base64url');
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
    if (!/^\d{1,12}$/.test(expiresPart)) return null;
    const expires = Number(expiresPart);
    const nowSeconds = now() / 1000;
    if (expires <= nowSeconds || expires - nowSeconds > lifetimeSeconds) return null;
    const account = users.get(Buffer.from(userPart, 'base64url').toString('utf8'));
    if (account === undefined) return null;
    const expectedTag = Buffer.from(accountTag(account));
    const givenTag = Buffer.from(tag);
    if (expectedTag.length !== givenTag.length || !timingSafeEqual(expectedTag, givenTag)) return null;
    return { username: account.username, expiresAt: new Date(expires * 1000) };
  };

  const setCookie = (value: string, maxAge: number): string => `${COOKIE_NAME}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

  async function signIn(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const text = (req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json') ? await readSmallBody(req) : (req.resume(), null);
    let username: unknown;
    let password: unknown;
    try {
      const parsed: unknown = text === null ? null : JSON.parse(text);
      if (typeof parsed === 'object' && parsed !== null) ({ username, password } = parsed as Record<string, unknown>);
    } catch {
      /* falls through to the 400 below */
    }
    if (typeof username !== 'string' || typeof password !== 'string' || username.length > 200) return json(res, 400, { error: 'badRequest' }, { connection: 'close' });

    const at = now();
    const name = username.trim().toLowerCase();
    const client = clientOf(req);
    const account = users.get(name);
    const logUser = account === undefined ? {} : { user: account.username };

    const wait = Math.max(perClient.waitSeconds(client, at), perUser.waitSeconds(name.slice(0, 64), at), site.waitSeconds('site', at));
    if (wait > 0) {
      log({ level: 'info', kind: 'accessGate', outcome: 'limited', ...logUser });
      return json(res, 429, { error: 'tooMany', retryAfterSeconds: wait }, { 'retry-after': String(wait) });
    }

    // The try is counted BEFORE the slow hash, in the same step as the limit check (no await between), so tries in flight count and
    // parallel requests cannot all pass the limit. A correct sign-in takes its try back below.
    const userKey = name.slice(0, 64);
    perClient.record(client, at);
    perUser.record(userKey, at);
    site.record('site', at);
    // An unknown user name is checked against a dummy hash, so both failures take the same time.
    let matches = false;
    try {
      matches = await verify(password, account?.stored ?? (await dummyHash()));
    } finally {
      // A check that ends any way but a correct password leaves the try counted (and no longer "still being checked").
      if (!matches) {
        perClient.confirm(client, at);
        perUser.confirm(userKey, at);
        site.confirm('site', at);
      }
    }
    if (account === undefined || !matches || password.length > MAX_PASSWORD_LENGTH) {
      if (matches) {
        perClient.confirm(client, at);
        perUser.confirm(userKey, at);
        site.confirm('site', at);
      }
      log({ level: 'info', kind: 'accessGate', outcome: 'failed', ...logUser });
      return json(res, 401, { error: 'invalid' });
    }
    perClient.release(client, at);
    perUser.release(userKey, at);
    site.release('site', at);
    log({ level: 'info', kind: 'accessGate', outcome: 'signedIn', user: account.username });
    return empty(res, 204, { 'set-cookie': setCookie(cookieFor(account, at), lifetimeSeconds) });
  }

  return {
    sessionOf,
    async handle(req, res, url) {
      const path = url.pathname;
      // Anything else under /access is the sign-in page and its files, which the static handler serves.
      if (path !== '/access/sign-in' && path !== '/access/session' && path !== '/access/sign-out') return false;
      const method = (req.method ?? 'GET').toUpperCase();
      const allowed = path === '/access/session' ? 'GET' : 'POST';
      if (method !== allowed) {
        req.resume();
        json(res, 405, { error: 'methodNotAllowed' }, { allow: allowed });
        return true;
      }
      if (path === '/access/sign-in') {
        await signIn(req, res);
      } else if (path === '/access/sign-out') {
        req.resume();
        const current = sessionOf(req);
        log({ level: 'info', kind: 'accessGate', outcome: 'signedOut', ...(current ? { user: current.username } : {}) });
        empty(res, 204, { 'set-cookie': setCookie('', 0) });
      } else {
        const current = sessionOf(req);
        if (current) json(res, 200, { signedIn: true, username: current.username, expiresAt: current.expiresAt.toISOString() });
        else json(res, 401, { signedIn: false });
      }
      return true;
    },
  };
}
