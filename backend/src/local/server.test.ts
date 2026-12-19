import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROUTE_MANIFEST } from '../http/routes.manifest.ts';
import { buildTestDeps } from '../../test/helpers/deps.ts';
import { createLocalRequestListener, createLocalServer, listen } from './server.ts';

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

  it('GET /api/types lists nine types; all are startable', async () => {
    const r = await get('/api/types', 'sam-ortiz');
    expect(r.status).toBe(200);
    expect(r.body.items?.map((t) => [t.id, t.startable])).toEqual(['innovation', 'security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement'].map((id) => [id, true]));
  });

  it('401 without a persona or with an unknown one', async () => {
    expect((await get('/api/me')).status).toBe(401);
    expect((await get('/api/types', 'nobody')).status).toBe(401);
  });

  it('serves the persona list without sign-in, and 404s unknown paths and other methods', async () => {
    const people = await get('/api/local/personas');
    expect(people.status).toBe(200);
    expect(people.body.items).toHaveLength(16);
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

  describe('test controls', () => {
    type ControlsBody = { switches: Record<string, string>; onCount: number };
    const send = async (method: string, body: unknown, persona?: string): Promise<{ status: number; body: ControlsBody }> => {
      const res = await fetch(`${base}/api/local/controls`, { method, headers: { 'content-type': 'application/json', ...(persona ? { 'X-Local-Persona': persona } : {}) }, body: body === undefined ? null : JSON.stringify(body) });
      return { status: res.status, body: (await res.json()) as ControlsBody };
    };
    const OFF = { ai: 'normal', virusCheck: 'normal', uploads: 'available', scoring: 'allowed', directory: 'up', sponsorPicker: 'approvedList' };

    it('shows every switch off after start, 401 without a persona', async () => {
      expect((await get('/api/local/controls')).status).toBe(401);
      const r = await get('/api/local/controls', 'sam-ortiz');
      expect(r.status).toBe(200);
      expect(r.body.switches).toEqual(OFF);
      expect(r.body.onCount).toBe(0);
    });

    it('PUT changes one switch and GET shows it; 400 for unknown switch or value; 401 without persona', async () => {
      expect((await send('PUT', { switch: 'ai', value: 'unavailable' })).status).toBe(401);
      const put = await send('PUT', { switch: 'ai', value: 'unavailable' }, 'sam-ortiz');
      expect(put.status).toBe(200);
      expect(put.body.switches).toEqual({ ...OFF, ai: 'unavailable' });
      expect(put.body.onCount).toBe(1);
      expect(((await get('/api/local/controls', 'sam-ortiz')).body.switches as Record<string, string>).ai).toBe('unavailable');
      expect((await send('PUT', { switch: 'nope', value: 'x' }, 'sam-ortiz')).status).toBe(400);
      expect((await send('PUT', { switch: 'ai', value: 'bogus' }, 'sam-ortiz')).status).toBe(400);
      expect((await send('PUT', { switch: 'uploads', value: 'unavailable' }, 'sam-ortiz')).status).toBe(400);
      expect((await fetch(`${base}/api/local/controls`, { method: 'PUT', headers: { 'X-Local-Persona': 'sam-ortiz' }, body: '{not json' })).status).toBe(400);
      expect(((await get('/api/local/controls', 'sam-ortiz')).body.switches as Record<string, string>).ai).toBe('unavailable');
    });

    it('DELETE turns all off; other methods are 404', async () => {
      await send('PUT', { switch: 'directory', value: 'down' }, 'sam-ortiz');
      expect((await send('DELETE', undefined)).status).toBe(401);
      const r = await send('DELETE', undefined, 'sam-ortiz');
      expect(r.status).toBe(200);
      expect(r.body.switches).toEqual(OFF);
      expect((await send('POST', {}, 'sam-ortiz')).status).toBe(404);
    });

    it('no manifest path starts with /api/local/, so the controls cannot be deployed', () => {
      expect(ROUTE_MANIFEST.filter((e) => e.path.startsWith('/api/local/'))).toEqual([]);
    });
  });

  describe('allowed hosts and the shared listener', () => {
    const statusFor = (port: number, host: string): Promise<number> =>
      new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: '/api/local/personas', headers: { Host: host } }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        });
        req.on('error', reject);
        req.end();
      });

    it('allowedHosts replaces the loopback set (case-insensitive, port ignored); the default is still loopback only', async () => {
      const { deps } = await buildTestDeps();
      const custom = createLocalServer({ deps, port: 0, allowedHosts: new Set(['site.example.org']) });
      await listen(custom, 0);
      try {
        const port = (custom.address() as AddressInfo).port;
        expect(await statusFor(port, 'Site.Example.org:8080')).toBe(200);
        expect(await statusFor(port, '127.0.0.1')).toBe(403);
        expect(await statusFor(port, 'evil.example.com')).toBe(403);
      } finally {
        await new Promise((r) => custom.close(r));
      }
    });

    it('createLocalRequestListener is the same pipeline createLocalServer wraps', async () => {
      const { deps } = await buildTestDeps();
      const listener = createLocalRequestListener({ deps, port: 0 });
      const wrapped = http.createServer((req, res) => void listener(req, res));
      await listen(wrapped, 0);
      try {
        expect(await statusFor((wrapped.address() as AddressInfo).port, '127.0.0.1')).toBe(200);
      } finally {
        await new Promise((r) => wrapped.close(r));
      }
    });
  });
});
