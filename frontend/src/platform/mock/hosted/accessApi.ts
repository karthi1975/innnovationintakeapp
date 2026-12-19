export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/**
 * The hosted site's door (D-87). Plain `fetch` on purpose, not the app's api client: the api client turns a 401
 * into `handleUnauthorized`, and this is what `handleUnauthorized` itself calls.
 *   POST /access/sign-in   { username, password } -> 204 | 401 { error: 'invalid' } | 429 { error: 'tooMany', retryAfterSeconds }
 *   GET  /access/session   -> 200 { signedIn: true, username, expiresAt } | 401 { signedIn: false }
 *   POST /access/sign-out  -> 204
 */
export type SessionState = { kind: 'signedIn'; username: string } | { kind: 'signedOut' } | { kind: 'unknown' };
export type SignInResult = { kind: 'ok' } | { kind: 'invalid' } | { kind: 'tooMany'; retryAfterSeconds: number } | { kind: 'unreachable' };

const SAME_ORIGIN: RequestInit = { credentials: 'same-origin', cache: 'no-store' };

export async function getSession(): Promise<SessionState> {
  try {
    const res = await fetch('/access/session', { ...SAME_ORIGIN, headers: { accept: 'application/json' } });
    if (res.status === 401) return { kind: 'signedOut' };
    if (res.status !== 200) return { kind: 'unknown' };
    const body = (await res.json()) as { signedIn?: unknown; username?: unknown };
    return body.signedIn === true && typeof body.username === 'string' ? { kind: 'signedIn', username: body.username } : { kind: 'signedOut' };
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
