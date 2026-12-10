import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestDeps } from '../../test/helpers/deps.ts';
import { createLocalServer, listen } from './server.ts';

let server: http.Server;
let base = '';

beforeAll(async () => {
  const { deps } = await buildTestDeps();
  server = createLocalServer({ deps, port: 0 });
  await listen(server, 0);
  const addr = server.address() as AddressInfo;
  expect(addr.address).toBe('127.0.0.1');
  base = `http://127.0.0.1:${addr.port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

const get = async (path: string, persona?: string): Promise<{ status: number; body: Record<string, unknown> & { items?: { id: string; startable: boolean }[] } }> => {
  const res = await fetch(`${base}${path}`, { headers: persona ? { 'X-Local-Persona': persona } : {} });
  return { status: res.status, body: (await res.json()) as never };
};

describe('local server', () => {
  it('binds the loopback address only', () => {
    expect((server.address() as AddressInfo).address).toBe('127.0.0.1');
  });

  it('GET /api/me as a persona returns that person with roles, domains and capabilities', async () => {
    const r = await get('/api/me', 'reviewer-two-domains');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: 'Mo Tanaka', roles: ['domain:security', 'domain:compliance'], domains: ['security', 'compliance'], capabilities: { phiWarning: true } });
  });

  it('GET /api/types lists four types; only Innovation is startable', async () => {
    const r = await get('/api/types', 'sam-ortiz');
    expect(r.status).toBe(200);
    expect(r.body.items?.map((t) => [t.id, t.startable])).toEqual([['innovation', true], ['npp', false], ['ai', false], ['edw', false]]);
  });

  it('401 without a persona or with an unknown one', async () => {
    expect((await get('/api/me')).status).toBe(401);
    expect((await get('/api/types', 'nobody')).status).toBe(401);
  });

  it('serves the persona list without sign-in, and 404s unknown paths and other methods', async () => {
    const people = await get('/api/local/personas');
    expect(people.status).toBe(200);
    expect(people.body.items).toHaveLength(15);
    expect((await get('/api/nothing', 'sam-ortiz')).status).toBe(404);
    const post = await fetch(`${base}/api/me`, { method: 'POST', headers: { 'X-Local-Persona': 'sam-ortiz' }, body: '{}' });
    expect(post.status).toBe(404);
  });

  it('refuses a request whose Host is not this machine', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const port = (server.address() as AddressInfo).port;
      const req = http.request({ host: '127.0.0.1', port, path: '/api/local/personas', headers: { Host: 'evil.example.com' } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(403);
  });
});
