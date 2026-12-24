// The local file store, on its own and behind the local server's signed `/local-blobs/*` routes, with the real attachment routes in front.
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeAggregate } from '../../../test/helpers/aggregates.ts';
import { buildTestDeps } from '../../../test/helpers/deps.ts';
import { createLocalServer, listen } from '../server.ts';
import { personaOid } from '../personas.ts';
import { DiskBlobStore } from './DiskBlobStore.ts';

let root = '';
let clockMs = Date.parse('2026-03-01T10:00:00.000Z');
let store: DiskBlobStore;
let server: Server;
let base = '';
let draftId = '';

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'intake-blobs-'));
  store = new DiskBlobStore({ root, now: () => clockMs });
  const rt = await buildTestDeps({ bootstrap: true });
  const agg = makeAggregate({ submitter: { oid: personaOid('sam-ortiz'), name: 'Sam Ortiz', email: 'sam@example.test' } });
  await rt.deps.submissionWriter.create(agg, []);
  draftId = agg.id;
  server = createLocalServer({ deps: { ...rt.deps, blobs: store }, port: 0, blobs: store });
  await listen(server, 0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await rm(root, { recursive: true, force: true });
});

const KEY = 'attachments/SUB1/ATT1';
const api = (path: string, init: RequestInit & { persona?: string } = {}) =>
  fetch(`${base}${path}`, { ...init, headers: { 'X-Local-Persona': init.persona ?? 'sam-ortiz', 'content-type': 'application/json', ...(init.headers ?? {}) } });

describe('DiskBlobStore', () => {
  it('refuses a key that is not exactly attachments/<id>/<id>, so nothing can leave the root', async () => {
    await expect(store.writeObject('attachments/../../etc/passwd', new Uint8Array(1), 'text/plain')).rejects.toThrow();
    await expect(store.createUpload('../x', { contentType: 'text/plain', maxBytes: 1, expiresInSeconds: 60 })).rejects.toThrow();
    await expect(store.head('attachments/a/b/c')).rejects.toThrow();
  });

  it('keeps bytes, content type and tags; head is null for a missing key; delete of a missing key succeeds', async () => {
    expect(await store.head(KEY)).toBeNull();
    await store.writeObject(KEY, new Uint8Array([1, 2, 3]), 'application/pdf');
    expect(await store.head(KEY)).toEqual({ size: 3, contentType: 'application/pdf', tags: {} });
    await store.tag(KEY, { state: 'clean' });
    expect((await store.head(KEY))!.tags).toEqual({ state: 'clean' });
    await store.delete(KEY);
    await store.delete(KEY);
    expect(await store.head(KEY)).toBeNull();
  });

  it('signs links: a changed size, name or key is refused, and a link expires', async () => {
    const t = await store.createUpload('attachments/S2/A2', { contentType: 'text/plain', maxBytes: 5, expiresInSeconds: 60 });
    const q = new URL(t.url, 'http://x').searchParams;
    expect(store.checkUpload('attachments/S2/A2', q)).toMatchObject({ ok: true, maxBytes: 5 });
    const bigger = new URLSearchParams(q);
    bigger.set('max', '500');
    expect(store.checkUpload('attachments/S2/A2', bigger)).toMatchObject({ ok: false, status: 403 });
    expect(store.checkUpload('attachments/S2/OTHER', q)).toMatchObject({ ok: false, status: 403 });
    clockMs += 61_000;
    expect(store.checkUpload('attachments/S2/A2', q)).toMatchObject({ ok: false, status: 403 });
    clockMs -= 61_000;
  });
});

describe('the attachment flow over real HTTP with the disk store behind the local server', () => {
  it('start, PUT the bytes to the signed URL, complete, then download the same bytes from a short-lived link', async () => {
    const body = Buffer.from('synthetic file content');
    const start = await api(`/api/submissions/${draftId}/attachments`, { method: 'POST', body: JSON.stringify({ filename: 'Notes-Private-Name.txt', contentType: 'text/plain', size: body.length }) });
    expect(start.status).toBe(201);
    const s = (await start.json()) as { attachment: { id: string }; upload: { url: string } };
    expect(s.upload.url).toMatch(/^\/api\/local-blobs\/attachments\//);
    expect(s.upload.url).not.toContain('Notes');
    const put = await fetch(`${base}${s.upload.url}`, { method: 'PUT', body });
    expect(put.status).toBe(200);
    const done = await api(`/api/submissions/${draftId}/attachments/${s.attachment.id}/complete`, { method: 'POST' });
    expect(done.status).toBe(200);
    expect(((await done.json()) as { attachment: { status: string } }).attachment.status).toBe('notScanned');
    const link = await api(`/api/submissions/${draftId}/attachments/${s.attachment.id}/download`);
    const l = (await link.json()) as { url: string; fileName: string };
    const got = await fetch(`${base}${l.url}`);
    expect(got.status).toBe(200);
    expect(Buffer.from(await got.arrayBuffer()).equals(body)).toBe(true);
    expect(got.headers.get('content-disposition')).toContain('attachment;');
    expect(got.headers.get('content-disposition')).toContain('Notes-Private-Name.txt');
    expect(got.headers.get('x-content-type-options')).toBe('nosniff');
    // On disk: ids only, under the root, and the name is nowhere in a path.
    const files = (await readdir(join(root, 'attachments', draftId))).join(' ');
    expect(files).not.toMatch(/Notes|\.txt/);
    expect((await stat(join(root, 'attachments', draftId, s.attachment.id))).size).toBe(body.length);
    // The link stops working after 5 minutes.
    clockMs += 301_000;
    expect((await fetch(`${base}${l.url}`)).status).toBe(403);
    clockMs -= 301_000;
  });

  it('enforces the declared size on the upload route (413) and keeps nothing', async () => {
    const start = await api(`/api/submissions/${draftId}/attachments`, { method: 'POST', body: JSON.stringify({ filename: 'a.txt', contentType: 'text/plain', size: 10 }) });
    const s = (await start.json()) as { attachment: { id: string }; upload: { url: string } };
    const put = await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: Buffer.alloc(50, 65) });
    expect(put.status).toBe(413);
    expect(((await put.json()) as { error: { code: string } }).error.code).toBe('PAYLOAD_TOO_LARGE');
    expect((await readdir(join(root, 'attachments', draftId))).filter((f) => f.startsWith(s.attachment.id))).toEqual([]);
    const complete = await api(`/api/submissions/${draftId}/attachments/${s.attachment.id}/complete`, { method: 'POST' });
    expect(complete.status).toBe(409);
  });

  it('refuses a tampered or expired upload link, and the same paths work without the /api prefix', async () => {
    const start = await api(`/api/submissions/${draftId}/attachments`, { method: 'POST', body: JSON.stringify({ filename: 'b.txt', contentType: 'text/plain', size: 4 }) });
    const s = (await start.json()) as { upload: { url: string } };
    expect((await fetch(`${base}${s.upload.url.replace('max=4', 'max=4000')}`, { method: 'PUT', body: 'abcd' })).status).toBe(403);
    expect((await fetch(`${base}${s.upload.url.replace('/api/local-blobs', '/local-blobs')}`, { method: 'PUT', body: 'abcd' })).status).toBe(200);
    clockMs += 901_000;
    expect((await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'abcd' })).status).toBe(403);
    clockMs -= 901_000;
    expect((await fetch(`${base}/api/local-blobs/attachments/../../secret?exp=1&sig=00`, { method: 'GET' })).status).toBeGreaterThanOrEqual(400);
  });

  it('an upload link works once: after the bytes are in, a second PUT is refused and the stored bytes do not change (S2)', async () => {
    const start = await api(`/api/submissions/${draftId}/attachments`, { method: 'POST', body: JSON.stringify({ filename: 'c.txt', contentType: 'text/plain', size: 4 }) });
    const s = (await start.json()) as { attachment: { id: string }; upload: { url: string } };
    expect((await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'good' })).status).toBe(200);
    const complete = await api(`/api/submissions/${draftId}/attachments/${s.attachment.id}/complete`, { method: 'POST' });
    expect(complete.status).toBe(200);
    // Same signed link, still inside its 15 minutes, same size: it must not replace what was checked.
    const swap = await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'evil' });
    expect(swap.status).toBe(409);
    expect(Buffer.from((await store.read(`attachments/${draftId}/${s.attachment.id}`))!).toString()).toBe('good');
  });

  it('a first upload that failed halfway can be sent again with the same link', async () => {
    const start = await api(`/api/submissions/${draftId}/attachments`, { method: 'POST', body: JSON.stringify({ filename: 'd.txt', contentType: 'text/plain', size: 4 }) });
    const s = (await start.json()) as { upload: { url: string } };
    expect((await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: Buffer.alloc(50, 65) })).status).toBe(413);
    expect((await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'abcd' })).status).toBe(200);
  });

  it('when the details of a stored file cannot be written, the object is taken out again and the same link can be used again (F6)', async () => {
    const start = await api(`/api/submissions/${draftId}/attachments`, { method: 'POST', body: JSON.stringify({ filename: 'e.txt', contentType: 'text/plain', size: 4 }) });
    const s = (await start.json()) as { attachment: { id: string }; upload: { url: string } };
    const key = `attachments/${draftId}/${s.attachment.id}`;
    // A folder where the details file goes makes writing it fail.
    const blocker = join(root, key + '.meta.json');
    await mkdir(blocker, { recursive: true });
    expect((await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'abcd' })).status).toBe(400);
    expect(await store.read(key)).toBeNull();
    expect((await readdir(join(root, 'attachments', draftId))).filter((f) => f.startsWith(s.attachment.id) && f !== `${s.attachment.id}.meta.json`)).toEqual([]);
    await rm(blocker, { recursive: true });
    expect((await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'abcd' })).status).toBe(200);
    expect(Buffer.from((await store.read(key))!).toString()).toBe('abcd');
  });

  it('after a file is removed, its old upload link does not take bytes again, even inside its 15 minutes (F6)', async () => {
    const start = await api(`/api/submissions/${draftId}/attachments`, { method: 'POST', body: JSON.stringify({ filename: 'f.txt', contentType: 'text/plain', size: 4 }) });
    const s = (await start.json()) as { attachment: { id: string }; upload: { url: string } };
    const key = `attachments/${draftId}/${s.attachment.id}`;
    expect((await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'good' })).status).toBe(200);
    await store.delete(key);
    expect(await store.head(key)).toBeNull();
    const again = await fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'evil' });
    expect(again.status).toBe(409);
    expect(await store.head(key)).toBeNull();
    expect(await store.read(key)).toBeNull();
  });

  it('a link whose upload failed before anything was kept is not used up by the failure, and two uploads at once keep exactly one (F6)', async () => {
    const start = await api(`/api/submissions/${draftId}/attachments`, { method: 'POST', body: JSON.stringify({ filename: 'g.txt', contentType: 'text/plain', size: 4 }) });
    const s = (await start.json()) as { attachment: { id: string }; upload: { url: string } };
    const key = `attachments/${draftId}/${s.attachment.id}`;
    const results = await Promise.all([fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'aaaa' }), fetch(`${base}${s.upload.url}`, { method: 'PUT', body: 'bbbb' })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const kept = Buffer.from((await store.read(key))!).toString();
    expect(['aaaa', 'bbbb']).toContain(kept);
  });
});
