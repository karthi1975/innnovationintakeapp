export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Security headers of the hosted test site (ARCH-hosted-test §3). The base set goes on every response with `setHeader`, before any
// handler runs, so a handler's own header wins (the blob download keeps its `content-security-policy: sandbox`).
import type { ServerResponse } from 'node:http';

/**
 * Web pages and their files. `style-src 'unsafe-inline'` is there because Fluent UI's styling engine adds style rules at run time;
 * scripts stay `'self'` only. Never add `'unsafe-eval'`.
 */
export const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/** API answers and the gate's JSON routes: nothing may load from them. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

const BASE_HEADERS: Readonly<Record<string, string>> = {
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'x-robots-tag': 'noindex, nofollow',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'cross-origin-opener-policy': 'same-origin',
};

/** The policy for a path: locked down for the API, blobs and the gate's JSON routes; the page policy for everything else. */
export function cspFor(pathname: string): string {
  if (pathname.startsWith('/api/') || pathname.startsWith('/local-blobs/') || pathname === '/access/sign-in' || pathname === '/access/session' || pathname === '/access/sign-out') return API_CSP;
  return PAGE_CSP;
}

/** Sets the base headers and the policy for the path. Call once per request, first. */
export function applyBaseHeaders(res: ServerResponse, pathname = '/'): void {
  for (const [name, value] of Object.entries(BASE_HEADERS)) res.setHeader(name, value);
  res.setHeader('content-security-policy', cspFor(pathname));
}
