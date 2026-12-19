import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../../test/helpers/deps.ts';
import { createLocalControls } from '../controls/state.ts';
import { MIN_SCRYPT, formatUserEntry, hashPassword, parseUsers } from './gate/accounts.ts';
import { createHostedServer } from './server.ts';

// Fake markers only.
const DOMAIN = 'intake-test.example.org';
const PW = 'fake-alice-pass-1234';
const SECRET = 'fake-session-secret-0123456789abcdef-xyz';
const START = Date.parse('2026-12-18T12:00:00.000Z');

let dir = '';
let server: http.Server;
let port = 0;
let clock = START;
const lines: string[] = [];
let cookie = '';
let stored = '';

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'intake-hosted-srv-'));
  const root = join(dir, 'dist-hosted');
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log(1)');
  stored = await hashPassword(PW, MIN_SCRYPT);
  const { deps } = await buildTestDeps();
  server = createHostedServer({
    local: { deps, controls: createLocalControls(), aiKeyFound: false, profile: 'frontDoor' },
    config: { publicDomain: DOMAIN, staticRoot: root, users: parseUsers(formatUserEntry('alice', stored)), sessionSecret: SECRET, sessionMinutes: 60 },
    now: () => clock,
    log: (event) => lines.push(JSON.stringify(event)),
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  rmSync(dir, { recursive: true, force: true });
});

interface Reply {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}
const call = (path: string, init: { method?: string; host?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Reply> =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method: init.method ?? 'GET', headers: { host: init.host ?? DOMAIN, ...init.headers } }, (res) => {
      let body = '';
      res.on('data', (c: Buffer) => (body += c.toString()));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end(init.body);
  });

const signIn = async (): Promise<string> => {
  const r = await call('/access/sign-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: PW }) });
  expect(r.status).toBe(204);
  return (r.headers['set-cookie']?.[0] ?? '').split(';')[0] as string;
};

describe('without a cookie', () => {
  it('the health check answers any Host; any other path with another Host is 403', async () => {
    for (const host of [DOMAIN, 'railway-health.internal', 'evil.example.com']) {
      const r = await call('/healthz', { host });
      expect(r.status).toBe(200);
      expect(JSON.parse(r.body)).toEqual({ status: 'ok' });
      expect(r.headers['cache-control']).toBe('no-store');
    }
    expect((await call('/', { host: 'evil.example.com' })).status).toBe(403);
    expect((await call('/access/session', { host: 'evil.example.com' })).status).toBe(403);
    expect((await call('/', { host: `${DOMAIN.toUpperCase()}:443` })).status).toBe(200);
  });

  it('the web pages, their assets and the robots file are public; there is no redirect to a sign-in page', async () => {
    for (const path of ['/', '/submissions/abc', '/access', '/assets/app-abc123.js']) expect((await call(path)).status, path).toBe(200);
    const robots = await call('/robots.txt');
    expect(robots.body).toBe('User-agent: *\nDisallow: /\n');
  });

  it('the three /access routes are reachable', async () => {
    expect((await call('/access/session')).status).toBe(401);
    expect((await call('/access/sign-out', { method: 'POST' })).status).toBe(204);
    expect((await call('/access/sign-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'fake-wrong-pass-0000' }) })).status).toBe(401);
  });

  it('every data route answers the gate 401, with persona header or not, whatever the method', async () => {
    const paths = ['/api/me', '/api/types', '/api/local/personas', '/api/local/status', '/api/local/paths', '/api/local/controls', '/api/local-blobs/anything', '/local-blobs/anything', '/api/nothing', '/api'];
    for (const path of paths) {
      for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
        const r = await call(path, { method, headers: { 'x-local-persona': 'sam-ortiz' } });
        expect(r.status, `${method} ${path}`).toBe(401);
        expect(JSON.parse(r.body)).toEqual({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to the test site first.' } });
      }
    }
  });

  it('a forged or expired cookie does not open the data routes', async () => {
    expect((await call('/api/me', { headers: { cookie: '__Host-intake-access=v1.YWxpY2U.9999999999.abc.def', 'x-local-persona': 'sam-ortiz' } })).status).toBe(401);
    cookie = await signIn();
    clock = START + 61 * 60_000;
    expect((await call('/api/me', { headers: { cookie, 'x-local-persona': 'sam-ortiz' } })).status).toBe(401);
    clock = START;
  });

  it('other methods on a page path are 404', async () => {
    expect((await call('/', { method: 'POST' })).status).toBe(404);
  });
});

describe('with a valid cookie', () => {
  it('the API works as on a local run, with the persona header', async () => {
    cookie = await signIn();
    const me = await call('/api/me', { headers: { cookie, 'x-local-persona': 'reviewer-two-domains' } });
    expect(me.status).toBe(200);
    expect(JSON.parse(me.body)).toMatchObject({ name: 'Mo Tanaka' });
    expect((await call('/api/me', { headers: { cookie } })).status).toBe(401);
    expect((await call('/api/local/personas', { headers: { cookie } })).status).toBe(200);
    expect((await call('/access/session', { headers: { cookie } })).status).toBe(200);
  });

  it('the test switches can be read but not changed', async () => {
    const headers = { cookie, 'x-local-persona': 'sam-ortiz', 'content-type': 'application/json' };
    expect((await call('/api/local/controls', { headers })).status).toBe(200);
    for (const method of ['PUT', 'DELETE']) {
      const r = await call('/api/local/controls', { method, headers, ...(method === 'PUT' ? { body: JSON.stringify({ switch: 'ai', value: 'unavailable' }) } : {}) });
      expect(r.status).toBe(404);
      expect(r.body).toContain('Test switches are not available on the shared test site.');
    }
    expect(JSON.parse((await call('/api/local/controls', { headers })).body).onCount).toBe(0);
  });
});

describe('headers', () => {
  it('every kind of response carries the base set; pages and API get their own policy', async () => {
    const replies = [await call('/'), await call('/assets/app-abc123.js'), await call('/healthz'), await call('/api/me'), await call('/access/session'), await call('/', { host: 'evil.example.com' }), await call('/robots.txt'), await call('/api/me', { headers: { cookie, 'x-local-persona': 'sam-ortiz' } })];
    for (const r of replies) {
      expect(r.headers['strict-transport-security']).toBe('max-age=31536000');
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['x-frame-options']).toBe('DENY');
      expect(r.headers['referrer-policy']).toBe('no-referrer');
      expect(r.headers['x-robots-tag']).toBe('noindex, nofollow');
      expect(r.headers['content-security-policy']).toBeDefined();
    }
    expect(replies[0]?.headers['content-security-policy']).toContain("script-src 'self'");
    expect(replies[3]?.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(replies[4]?.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
  });
});

describe('logs', () => {
  it('gate events never hold the password, the cookie, the hash or the secret', async () => {
    const all = lines.join('\n');
    expect(all).toContain('signedIn');
    for (const secret of [PW, SECRET, stored, cookie.split('=')[1] as string, 'fake-wrong-pass-0000']) expect(all).not.toContain(secret);
  });
});
