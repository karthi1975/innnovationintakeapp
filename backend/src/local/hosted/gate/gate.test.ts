import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIN_SCRYPT, formatUserEntry, hashPassword, parseUsers, verifyPassword } from './accounts.ts';
import { createAccessGate, type AccessGate } from './gate.ts';

// Fake markers only: none of these is a real password, hash or secret.
const PW_ALICE = 'fake-alice-pass-1234';
const PW_BOB = 'fake-bobby-pass-5678';
const SECRET = 'fake-session-secret-0123456789abcdef-xyz';
const START = Date.parse('2026-12-18T12:00:00.000Z');

let hashAlice = '';
let hashBob = '';
let lines: string[] = [];
let clock = START;
let verifyCalls = 0;
let server: http.Server;
let base = '';
let gate: AccessGate;
let usersText = '';

const build = (users: string, secret = SECRET, minutes = 60): AccessGate =>
  createAccessGate({
    users: parseUsers(users),
    secret,
    sessionMinutes: minutes,
    now: () => clock,
    log: (event) => lines.push(JSON.stringify(event)),
    verify: async (p, s) => {
      verifyCalls += 1;
      return verifyPassword(p, s);
    },
  });

beforeAll(async () => {
  hashAlice = await hashPassword(PW_ALICE, MIN_SCRYPT);
  hashBob = await hashPassword(PW_BOB, MIN_SCRYPT);
  usersText = [formatUserEntry('alice', hashAlice), formatUserEntry('bob.b', hashBob)].join('\n');
  server = http.createServer((req, res) => {
    void (async () => {
      const handled = await gate.handle(req, res, new URL(req.url ?? '/', 'http://x'));
      if (!handled) {
        res.writeHead(200, { 'x-signed-in': gate.sessionOf(req)?.username ?? 'no' });
        res.end('inner');
      }
    })();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

const fresh = (): void => {
  clock = START;
  lines = [];
  verifyCalls = 0;
  gate = build(usersText);
};

const signIn = (body: unknown, headers: Record<string, string> = {}, raw = false): Promise<Response> =>
  fetch(`${base}/access/sign-in`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: raw ? (body as string) : JSON.stringify(body) });

const cookieOf = (res: Response): string => (res.headers.get('set-cookie') ?? '').split(';')[0] as string;

const session = (cookie?: string): Promise<Response> => fetch(`${base}/access/session`, { headers: cookie ? { cookie } : {} });

describe('sign-in', () => {
  it('204 and a cookie with the required attributes for the right user name and password', async () => {
    fresh();
    const res = await signIn({ username: 'alice', password: PW_ALICE });
    expect(res.status).toBe(204);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie.startsWith('__Host-intake-access=')).toBe(true);
    for (const attr of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=3600']) expect(setCookie.split('; ')).toContain(attr);
    expect(setCookie).not.toMatch(/Domain=/i);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('compares the user name without regard to case', async () => {
    fresh();
    expect((await signIn({ username: 'ALICE', password: PW_ALICE })).status).toBe(204);
  });

  it('401 invalid for a wrong password and for an unknown user: same status, body and headers, and a hash check in both', async () => {
    fresh();
    const wrong = await signIn({ username: 'alice', password: 'fake-wrong-pass-0000' });
    const callsAfterWrong = verifyCalls;
    const unknown = await signIn({ username: 'nobody', password: 'fake-wrong-pass-0000' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual({ error: 'invalid' });
    expect(await unknown.json()).toEqual({ error: 'invalid' });
    expect(Object.fromEntries(unknown.headers)).toEqual({ ...Object.fromEntries(wrong.headers), date: unknown.headers.get('date') });
    expect(wrong.headers.get('set-cookie')).toBeNull();
    expect(unknown.headers.get('set-cookie')).toBeNull();
    // The unknown user is checked against a dummy hash: one scrypt check each.
    expect(callsAfterWrong).toBe(1);
    expect(verifyCalls).toBe(2);
  });

  it('400 for a body that is not JSON, has the wrong shape, or is not application/json; 405 for other methods', async () => {
    fresh();
    expect((await signIn('{nope', {}, true)).status).toBe(400);
    expect((await signIn({ username: 5, password: 'x' })).status).toBe(400);
    expect((await signIn({ username: 'alice' })).status).toBe(400);
    expect((await signIn('x'.repeat(5000), {}, true)).status).toBe(400);
    const form = await fetch(`${base}/access/sign-in`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'username=alice' });
    expect(form.status).toBe(400);
    const get = await fetch(`${base}/access/sign-in`);
    expect(get.status).toBe(405);
    expect(get.headers.get('allow')).toBe('POST');
  });

  it('a password over 128 characters is simply invalid', async () => {
    fresh();
    expect((await signIn({ username: 'alice', password: 'a'.repeat(200) })).status).toBe(401);
  });
});

describe('session', () => {
  it('200 with the user name and an expiry one hour on; 401 without a cookie', async () => {
    fresh();
    const cookie = cookieOf(await signIn({ username: 'Alice', password: PW_ALICE }));
    const ok = await session(cookie);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ signedIn: true, username: 'alice', expiresAt: '2026-12-18T13:00:00.000Z' });
    expect(ok.headers.get('cache-control')).toBe('no-store');
    const none = await session();
    expect(none.status).toBe(401);
    expect(await none.json()).toEqual({ signedIn: false });
  });

  it('is valid until the configured minutes have passed and not after (injected clock)', async () => {
    fresh();
    const cookie = cookieOf(await signIn({ username: 'alice', password: PW_ALICE }));
    clock = START + 59 * 60_000 + 59_000;
    expect((await session(cookie)).status).toBe(200);
    clock = START + 60 * 60_000;
    expect((await session(cookie)).status).toBe(401);
  });

  it('honours HOSTED_SESSION_MINUTES', async () => {
    fresh();
    gate = build(usersText, SECRET, 5);
    const res = await signIn({ username: 'alice', password: PW_ALICE });
    expect(res.headers.get('set-cookie')).toContain('Max-Age=300');
    const cookie = cookieOf(res);
    clock = START + 5 * 60_000;
    expect((await session(cookie)).status).toBe(401);
  });

  it('rejects a tampered, wrong-version or foreign-secret cookie', async () => {
    fresh();
    const cookie = cookieOf(await signIn({ username: 'alice', password: PW_ALICE }));
    const [name, value] = cookie.split('=') as [string, string];
    const parts = value.split('.');
    const swapUser = [parts[0], Buffer.from('bob.b').toString('base64url'), ...parts.slice(2)].join('.');
    const longer = [parts[0], parts[1], String(Number(parts[2]) + 3600), ...parts.slice(3)].join('.');
    for (const bad of [swapUser, longer, value.replace(/^v1/, 'v2'), `${value}x`, value.slice(0, -2), 'garbage', '']) {
      expect((await session(`${name}=${bad}`)).status, bad).toBe(401);
    }
    const other = build(usersText, `${SECRET}-other`);
    gate = other;
    expect((await session(cookie)).status).toBe(401);
  });

  it('ends when the password changes or the account is removed', async () => {
    fresh();
    const cookie = cookieOf(await signIn({ username: 'alice', password: PW_ALICE }));
    gate = build([formatUserEntry('alice', await hashPassword(PW_ALICE, MIN_SCRYPT)), formatUserEntry('bob.b', hashBob)].join(','));
    expect((await session(cookie)).status).toBe(401);
    gate = build(formatUserEntry('bob.b', hashBob));
    expect((await session(cookie)).status).toBe(401);
    gate = build(usersText);
    expect((await session(cookie)).status).toBe(200);
  });

  it('sign-out is 204 and clears the cookie', async () => {
    fresh();
    const cookie = cookieOf(await signIn({ username: 'alice', password: PW_ALICE }));
    const out = await fetch(`${base}/access/sign-out`, { method: 'POST', headers: { cookie } });
    expect(out.status).toBe(204);
    const setCookie = out.headers.get('set-cookie') ?? '';
    expect(setCookie.startsWith('__Host-intake-access=;')).toBe(true);
    expect(setCookie).toContain('Max-Age=0');
    expect(setCookie.split('; ')).toEqual(expect.arrayContaining(['HttpOnly', 'Secure', 'Path=/']));
    expect((await fetch(`${base}/access/sign-out`)).status).toBe(405);
  });

  it('only the gate routes are handled; every other path is left to the caller, which sees whether a session exists', async () => {
    fresh();
    const cookie = cookieOf(await signIn({ username: 'alice', password: PW_ALICE }));
    expect((await fetch(`${base}/api/me`)).headers.get('x-signed-in')).toBe('no');
    expect((await fetch(`${base}/api/me`, { headers: { cookie } })).headers.get('x-signed-in')).toBe('alice');
    expect((await fetch(`${base}/access/other`)).headers.get('x-signed-in')).toBe('no');
  });
});

describe('attempt limits', () => {
  const bad = (username: string, ip: string): Promise<Response> => signIn({ username, password: 'fake-wrong-pass-0000' }, { 'x-real-ip': ip });

  it('429 tooMany after 5 wrong tries from one client, with the seconds to wait; the window passes with the clock', async () => {
    fresh();
    for (let i = 0; i < 5; i += 1) expect((await bad(`user${i}`, '10.0.0.1')).status).toBe(401);
    const limited = await bad('user9', '10.0.0.1');
    expect(limited.status).toBe(429);
    const body = (await limited.json()) as { error: string; retryAfterSeconds: number };
    expect(body.error).toBe('tooMany');
    expect(body.retryAfterSeconds).toBeGreaterThan(0);
    expect(body.retryAfterSeconds).toBeLessThanOrEqual(900);
    expect(limited.headers.get('retry-after')).toBe(String(body.retryAfterSeconds));
    // Even the right password is refused while limited.
    expect((await signIn({ username: 'alice', password: PW_ALICE }, { 'x-real-ip': '10.0.0.1' })).status).toBe(429);
    clock = START + 15 * 60_000 + 1000;
    expect((await signIn({ username: 'alice', password: PW_ALICE }, { 'x-real-ip': '10.0.0.1' })).status).toBe(204);
  });

  it('429 after 5 wrong tries against one user name from different clients', async () => {
    fresh();
    for (let i = 0; i < 5; i += 1) expect((await bad('alice', `10.0.1.${i}`)).status).toBe(401);
    expect((await bad('ALICE', '10.0.1.99')).status).toBe(429);
    // Another user name from a new client is not affected.
    expect((await bad('bob.b', '10.0.1.98')).status).toBe(401);
  });

  it('counts an unknown user name the same way, so the limit does not reveal which names exist', async () => {
    fresh();
    for (let i = 0; i < 5; i += 1) await bad('ghost', `10.0.2.${i}`);
    expect((await bad('ghost', '10.0.2.99')).status).toBe(429);
  });

  it('429 for the whole site after 30 wrong tries in an hour, whatever the client and user name', async () => {
    fresh();
    for (let i = 0; i < 30; i += 1) {
      clock = START + i * 60_000;
      expect((await bad(`name${i}`, `10.1.0.${i}`)).status).toBe(401);
    }
    clock = START + 31 * 60_000;
    expect((await bad('another', '10.2.0.1')).status).toBe(429);
    clock = START + 61 * 60_000;
    expect((await bad('another', '10.2.0.1')).status).toBe(401);
  });

  it('takes the client from X-Real-IP, else the first X-Forwarded-For entry', async () => {
    fresh();
    for (let i = 0; i < 5; i += 1) await signIn({ username: `u${i}x`, password: 'fake-wrong-pass-0000' }, { 'x-forwarded-for': '10.3.0.1, 172.16.0.1' });
    expect((await signIn({ username: 'zzz', password: 'x' }, { 'x-forwarded-for': '10.3.0.1, 172.16.0.2' })).status).toBe(429);
    expect((await signIn({ username: 'zzz', password: 'x' }, { 'x-forwarded-for': '10.3.0.2' })).status).toBe(401);
  });
});

describe('attempts in flight count before the password check (S1)', () => {
  it('parallel wrong tries from one client are limited while the slow check is still running', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => {
      release = r;
    });
    let calls = 0;
    const slow = createAccessGate({
      users: parseUsers(usersText),
      secret: SECRET,
      sessionMinutes: 60,
      now: () => clock,
      log: () => undefined,
      verify: async () => {
        calls += 1;
        await held;
        return false;
      },
    });
    const prev = gate;
    gate = slow;
    clock = START;
    const tries = Array.from({ length: 12 }, (_, i) => signIn({ username: `user${i}`, password: 'fake-wrong-pass-0000' }, { 'x-real-ip': '10.7.0.1' }));
    // Wait until the limited ones have answered; the five allowed are still hashing.
    await new Promise((r) => setTimeout(r, 300));
    release();
    const statuses = (await Promise.all(tries)).map((r) => r.status);
    gate = prev;
    expect(calls).toBe(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(7);
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
  });

  it('a correct sign-in is not counted against the limit afterwards', async () => {
    fresh();
    const ip = { 'x-real-ip': '10.7.1.1' };
    for (let i = 0; i < 3; i += 1) await signIn({ username: 'alice', password: 'fake-wrong-pass-0000' }, ip);
    for (let i = 0; i < 6; i += 1) expect((await signIn({ username: 'bob.b', password: PW_BOB }, { 'x-real-ip': `10.7.2.${i}` })).status).toBe(204);
    // 6 right tries did not use up bob's or the site's budget: a wrong one is still just 401.
    expect((await signIn({ username: 'bob.b', password: 'fake-wrong-pass-0000' }, { 'x-real-ip': '10.7.3.1' })).status).toBe(401);
    expect((await signIn({ username: 'alice', password: PW_ALICE }, ip)).status).toBe(204);
  });
});

describe('tries still being checked give a short wait (F7)', () => {
  const slowGate = (answer: (p: string) => boolean) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => {
      release = r;
    });
    const g = createAccessGate({
      users: parseUsers(usersText),
      secret: SECRET,
      sessionMinutes: 60,
      now: () => clock,
      log: () => undefined,
      verify: async (p) => {
        await held;
        return answer(p);
      },
    });
    return { g, release };
  };
  const retryAfter = (r: { headers: Headers }): number => Number(r.headers.get('retry-after'));

  it('eight correct sign-ins at once by one person: the ones turned away are told to wait a few seconds, and can then sign in', async () => {
    const { g, release } = slowGate((p) => p === PW_ALICE);
    const prev = gate;
    gate = g;
    clock = START;
    const ip = { 'x-real-ip': '10.8.0.1' };
    const tries = Array.from({ length: 8 }, () => signIn({ username: 'alice', password: PW_ALICE }, ip));
    await new Promise((r) => setTimeout(r, 300));
    release();
    const results = await Promise.all(tries);
    const limited = results.filter((r) => r.status === 429);
    expect(results.filter((r) => r.status === 204)).toHaveLength(5);
    expect(limited).toHaveLength(3);
    for (const r of limited) expect(retryAfter(r)).toBeLessThanOrEqual(5);
    // The five were correct, so they used up nothing: the same person signs in again at once.
    expect((await signIn({ username: 'alice', password: PW_ALICE }, ip)).status).toBe(204);
    gate = prev;
  });

  it('parallel wrong tries stay limited exactly as before: five checked, the rest turned away, and afterwards the long wait applies', async () => {
    const { g, release } = slowGate(() => false);
    const prev = gate;
    gate = g;
    clock = START;
    const ip = { 'x-real-ip': '10.8.0.2' };
    const tries = Array.from({ length: 8 }, () => signIn({ username: 'alice', password: 'fake-wrong-pass-0000' }, ip));
    await new Promise((r) => setTimeout(r, 300));
    release();
    const results = await Promise.all(tries);
    expect(results.filter((r) => r.status === 401)).toHaveLength(5);
    expect(results.filter((r) => r.status === 429)).toHaveLength(3);
    const after = await signIn({ username: 'alice', password: PW_ALICE }, ip);
    expect(after.status).toBe(429);
    expect(retryAfter(after)).toBeGreaterThan(800);
    gate = prev;
  });
});

describe('what is logged', () => {
  it('records gate events with the user name only when the account exists, and never the password, cookie, hash or address', async () => {
    fresh();
    const ok = await signIn({ username: 'alice', password: PW_ALICE }, { 'x-real-ip': '10.9.9.9' });
    const cookie = cookieOf(ok);
    await signIn({ username: 'alice', password: 'fake-wrong-pass-0000' }, { 'x-real-ip': '10.9.9.9' });
    await signIn({ username: PW_BOB, password: 'fake-wrong-pass-0000' }, { 'x-real-ip': '10.9.9.9' });
    for (let i = 0; i < 6; i += 1) await signIn({ username: 'ghost', password: 'fake-wrong-pass-0000' }, { 'x-real-ip': '10.9.9.9' });
    await fetch(`${base}/access/sign-out`, { method: 'POST', headers: { cookie } });
    const events = lines.map((l) => JSON.parse(l) as { kind: string; outcome: string; user?: string });
    expect(events.every((e) => e.kind === 'accessGate')).toBe(true);
    expect(events.map((e) => e.outcome)).toEqual(expect.arrayContaining(['signedIn', 'failed', 'limited', 'signedOut']));
    expect(events.find((e) => e.outcome === 'signedIn')?.user).toBe('alice');
    expect(events.find((e) => e.outcome === 'signedOut')?.user).toBe('alice');
    expect(events.filter((e) => e.user !== undefined).every((e) => e.user === 'alice')).toBe(true);
    const all = lines.join('\n');
    for (const secret of [PW_ALICE, PW_BOB, 'fake-wrong-pass-0000', cookie.split('=')[1] as string, hashAlice, hashBob, SECRET, '10.9.9.9']) {
      expect(all).not.toContain(secret);
    }
    expect(all).not.toContain(hashAlice.split('$')[4] as string);
  });
});
