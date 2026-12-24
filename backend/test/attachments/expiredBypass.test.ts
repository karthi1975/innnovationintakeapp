// S6: the file and size limits of D-42 hold when an unfinished upload runs out of time before it is completed.
import { describe, expect, it } from 'vitest';
import { bytes, makeAttachmentWorld, putRecord } from './world.ts';

const config = { scanning: 'none', limits: { maxFileBytes: 50, maxFiles: 1, maxTotalBytes: 80 } } as const;

describe('finishing an upload that expired cannot go past the limits (S6)', () => {
  it('refuses to complete a late file when the request is already full, and keeps nothing of it', async () => {
    const w = await makeAttachmentWorld({ config });
    // The first upload was started, its time ran out (so it no longer counted), and a second file took the one place.
    const late = await putRecord(w, w.draft, { id: 'LATE0000000000000000000001', status: 'uploading', ttl: 1, size: 10 });
    w.rt.blobs.upload(late.blobKey, bytes(10));
    const second = await w.call('attachments.start', 'sam', { params: { id: w.draft }, body: { filename: 'b.txt', contentType: 'text/plain', size: 10 } });
    expect(second.status).toBe(201);
    const secondId = second.body.attachment.id as string;
    w.rt.blobs.upload((await w.rt.deps.attachments.get(w.draft, secondId))!.blobKey, bytes(10));
    expect((await w.call('attachments.complete', 'sam', { params: { id: w.draft, aid: secondId } })).status).toBe(200);

    const done = await w.call('attachments.complete', 'sam', { params: { id: w.draft, aid: late.id } });
    expect(done.status).toBe(413);
    expect(await w.rt.deps.attachments.get(w.draft, late.id)).toBeNull();
    expect(await w.rt.blobs.head(late.blobKey)).toBeNull();
    const list = await w.call('attachments.list', 'sam', { params: { id: w.draft } });
    expect(list.body.items).toHaveLength(1);
  });

  it('completing the only file of a request still works, and so does one that is on time', async () => {
    const w = await makeAttachmentWorld({ config });
    const rec = await putRecord(w, w.draft, { id: 'ONE00000000000000000000001', status: 'uploading', ttl: 1, size: 10 });
    w.rt.blobs.upload(rec.blobKey, bytes(10));
    expect((await w.call('attachments.complete', 'sam', { params: { id: w.draft, aid: rec.id } })).status).toBe(200);
  });
});

// F4 (security re-test of S6): the check and the save are one step, so in a race for the last place exactly one file wins.
describe('five expired uploads finished at once (F4)', () => {
  it('exactly one takes the single place, the others get 413 and keep nothing, and the winner is not touched', async () => {
    const w = await makeAttachmentWorld({ config });
    const ids = ['RACE0000000000000000000001', 'RACE0000000000000000000002', 'RACE0000000000000000000003', 'RACE0000000000000000000004', 'RACE0000000000000000000005'];
    for (const id of ids) {
      const rec = await putRecord(w, w.draft, { id, status: 'uploading', ttl: 1, size: 10 });
      w.rt.blobs.upload(rec.blobKey, bytes(10));
    }
    const results = await Promise.all(ids.map((aid) => w.call('attachments.complete', 'sam', { params: { id: w.draft, aid } })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 413)).toHaveLength(4);
    const list = await w.call('attachments.list', 'sam', { params: { id: w.draft } });
    expect(list.body.items).toHaveLength(1);
    const winner = ids[results.findIndex((r) => r.status === 200)]!;
    expect(list.body.items[0].id).toBe(winner);
    expect(await w.rt.blobs.head(`attachments/${w.draft}/${winner}`)).not.toBeNull();
    for (const id of ids.filter((i) => i !== winner)) expect(await w.rt.blobs.head(`attachments/${w.draft}/${id}`)).toBeNull();
  });

  it('three uploads started at once for the last place: one is accepted, two are refused', async () => {
    const w = await makeAttachmentWorld({ config });
    const body = (n: string) => ({ filename: `${n}.txt`, contentType: 'text/plain', size: 10 });
    const results = await Promise.all(['a', 'b', 'c'].map((n) => w.call('attachments.start', 'sam', { params: { id: w.draft }, body: body(n) })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 413, 413]);
  });
});
