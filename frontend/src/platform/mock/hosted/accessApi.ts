export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/**
 * The hosted site's door (D-87). Plain `fetch` on purpose, not the app's api client: the api client turns a 401
 * into `handleUnauthorized`, and this is what `handleUnauthorized` itself calls.
 *   POST /access/sign-in   { username, password } -> 204 | 401 { error: 'invalid' } | 429 { error: 'tooMany', retryAfterSeconds }
 *   GET  /access/session   -> 200 { signedIn: true, username, expiresAt } | 401 { signedIn: false }
 *   POST /access/sign-out  -> 204
 */
export type SessionState = { kind: 'signedIn'; username: string; /** When it ends, by this computer's clock; null when the server did not say. */ endsAt: number | null } | { kind: 'signedOut' } | { kind: 'unknown' };
export type SignInResult = { kind: 'ok' } | { kind: 'invalid' } | { kind: 'tooMany'; retryAfterSeconds: number } | { kind: 'unreachable' };

const SAME_ORIGIN: RequestInit = { credentials: 'same-origin', cache: 'no-store' };

/** The end of the session by this computer's clock. The time left is counted from the server's own time, so a wrong clock here does not matter. */
function endOf(res: Response, expiresAt: unknown): number | null {
  const end = typeof expiresAt === 'string' ? Date.parse(expiresAt) : Number.NaN;
  if (Number.isNaN(end)) return null;
  const server = Date.parse(res.headers.get('date') ?? '');
  return Number.isNaN(server) ? end : Date.now() + (end - server);
}

export async function getSession(): Promise<SessionState> {
  try {
    const res = await fetch('/access/session', { ...SAME_ORIGIN, headers: { accept: 'application/json' } });
    if (res.status === 401) return { kind: 'signedOut' };
    if (res.status !== 200) return { kind: 'unknown' };
    const body = (await res.json()) as { signedIn?: unknown; username?: unknown; expiresAt?: unknown };
    return body.signedIn === true && typeof body.username === 'string' ? { kind: 'signedIn', username: body.username, endsAt: endOf(res, body.expiresAt) } : { kind: 'signedOut' };
  } catch {
    return { kind: 'unknown' };
  }
}

export async function signIn(username: string, password: string): Promise<SignInResult> {
  try {
    const res = await fetch('/access/sign-in', {
      ...SAME_ORIGIN,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (res.status === 204 || res.status === 200) return { kind: 'ok' };
    if (res.status === 401) return { kind: 'invalid' };
    if (res.status === 429) {
      const body = (await res.json().catch(() => ({}))) as { retryAfterSeconds?: unknown };
      return { kind: 'tooMany', retryAfterSeconds: typeof body.retryAfterSeconds === 'number' ? body.retryAfterSeconds : 60 };
    }
    return { kind: 'unreachable' };
  } catch {
    return { kind: 'unreachable' };
  }
}

export async function signOut(): Promise<void> {
  try {
    await fetch('/access/sign-out', { ...SAME_ORIGIN, method: 'POST' });
  } catch {
    // The page still returns to the sign-in step; the session ends on its own within the hour.
  }
}
