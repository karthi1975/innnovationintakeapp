// File attachments through the real routes (T25) and the document kind tag (D09). One suite, run on the in-memory table and on
// DynamoDB Local. Every outcome is read from the HTTP status and body the pipeline returns.
import { afterEach, describe, expect, it } from 'vitest';
import { applyScanResult } from '../../src/usecases/attachments/index.ts';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { ok } from '../workspace/world.ts';
import { bytes, makeAttachmentWorld, mimeFor, putRecord, uploadFile, type AttachmentWorld } from './world.ts';

interface Env {
  table: () => Promise<{ table?: ItemTable; dispose: () => Promise<void> }>;
}

const MB = 1024 * 1024;

export function runAttachmentsSuite(name: string, env: Env): void {
  describe(`Attachments: ${name}`, () => {
    let dispose: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await dispose?.();
      dispose = undefined;
    });
    async function world(opts: Parameters<typeof makeAttachmentWorld>[0] = {}): Promise<AttachmentWorld> {
      const made = await env.table();
      dispose = made.dispose;
      return makeAttachmentWorld({ ...opts, ...(made.table ? { table: made.table } : {}) });
    }
    const start = (w: AttachmentWorld, who: string | undefined, id: string, body: Record<string, unknown>) => w.call('attachments.start', who, { params: { id }, body });
    const file = (filename: string, size = 100, extra: Record<string, unknown> = {}) => ({ filename, contentType: mimeFor(filename), size, ...extra });

    describe('limits and types', () => {
      it('refuses a file over 25 MB with 413 and says the limit in plain words', async () => {
        const w = await world();
        const r = await start(w, 'sam', w.draft, file('big.pdf', 26 * MB));
        expect(r.status).toBe(413);
        expect(r.body.error.message).toMatch(/at most 25 MB/);
      });

      it('refuses the 21st file with 413', async () => {
        const w = await world();
        for (let i = 0; i < 20; i += 1) expect((await start(w, 'sam', w.draft, file(`f${i}.txt`, 10))).status).toBe(201);
        const r = await start(w, 'sam', w.draft, file('one-more.txt', 10));
        expect(r.status).toBe(413);
        expect(r.body.error.message).toMatch(/at most 20 files/);
      });

      it('refuses a request total over 100 MB with 413', async () => {
        const w = await world();
        for (let i = 0; i < 4; i += 1) expect((await start(w, 'sam', w.draft, file(`part${i}.pdf`, 25 * MB))).status).toBe(201);
        const r = await start(w, 'sam', w.draft, file('last.pdf', 1));
        expect(r.status).toBe(413);
        expect(r.body.error.message).toMatch(/100 MB/);
      });

      it('refuses types that are not allowed with 415, by extension and by MIME type, and lists what is allowed', async () => {
        const w = await world();
        const exe = await start(w, 'sam', w.draft, { filename: 'tool.exe', contentType: 'application/x-msdownload', size: 10 });
        expect(exe.status).toBe(415);
        expect(exe.body.error.message).toMatch(/PDF, Word \(\.docx\)/);
        const lie = await start(w, 'sam', w.draft, { filename: 'notes.pdf', contentType: 'text/plain', size: 10 });
        expect(lie.status).toBe(415);
        const noExt = await start(w, 'sam', w.draft, { filename: 'README', contentType: 'text/plain', size: 10 });
        expect(noExt.status).toBe(415);
        expect((await start(w, 'sam', w.draft, { filename: 'photo.JPG', contentType: 'image/jpeg', size: 10 })).status).toBe(201);
      });

      it('refuses an empty file with 400 and a malformed body with 400', async () => {
        const w = await world();
        expect((await start(w, 'sam', w.draft, file('empty.txt', 0))).status).toBe(400);
        expect((await start(w, 'sam', w.draft, { filename: '', contentType: 'text/plain', size: 5 })).status).toBe(400);
      });

      it('lets limits be configuration', async () => {
        const w = await world({ config: { scanning: 'none', limits: { maxFileBytes: 50, maxFiles: 1, maxTotalBytes: 80 } } });
        expect((await start(w, 'sam', w.draft, file('a.txt', 60))).status).toBe(413);
        expect((await start(w, 'sam', w.draft, file('a.txt', 40))).status).toBe(201);
        expect((await start(w, 'sam', w.draft, file('b.txt', 10))).status).toBe(413);
      });

      it('does not count an upload that was never finished once its time is up', async () => {
        const w = await world({ config: { scanning: 'none', limits: { maxFileBytes: 50, maxFiles: 1, maxTotalBytes: 80 } } });
        await putRecord(w, w.draft, { id: 'STALE000000000000000000001', status: 'uploading', ttl: 1 });
        expect((await start(w, 'sam', w.draft, file('a.txt', 40))).status).toBe(201);
      });
    });

    describe('who may attach', () => {
      it('401 without a person; another submitter gets 403 even for a file the limits would refuse', async () => {
        const w = await world();
        expect((await start(w, undefined, w.draft, file('a.pdf'))).status).toBe(401);
        expect((await start(w, 'jamie', w.draft, file('a.pdf'))).status).toBe(403);
        expect((await start(w, 'jamie', w.draft, file('big.pdf', 99 * MB))).status).toBe(403);
      });

      it('the owner may attach in draft, but not while the request is with reviewers (409)', async () => {
        const w = await world();
        expect((await start(w, 'sam', w.draft, file('a.pdf'))).status).toBe(201);
        const r = await start(w, 'sam', w.review, file('a.pdf'));
        expect(r.status).toBe(409);
        expect(r.body.error.code).toBe('WRONG_STAGE');
      });

      it('an analyst or admin may attach in any open stage, and not once the request is closed', async () => {
        const w = await world();
        for (const who of ['bea', 'ada']) {
          expect((await start(w, who, w.draft, file('a.pdf'))).status).toBe(201);
          expect((await start(w, who, w.review, file('a.pdf'))).status).toBe(201);
          expect((await start(w, who, w.decided, file('a.pdf'))).status).toBe(409);
        }
      });

      it('a reviewer of a routed domain may attach in domain review; a reviewer of a domain not routed gets 403', async () => {
        const w = await world();
        expect((await start(w, 'dana', w.review, file('a.pdf'))).status).toBe(201);
        expect((await start(w, 'cal', w.review, file('a.pdf'))).status).toBe(201);
        expect((await start(w, 'rae', w.review, file('a.pdf'))).status).toBe(403);
        // Not in review at all: a reviewer cannot reach a draft.
        expect((await start(w, 'dana', w.draft, file('a.pdf'))).status).toBe(403);
      });

      it('answers 404 for a request that is not there', async () => {
        const w = await world();
        expect((await start(w, 'bea', 'NOPE', file('a.pdf'))).status).toBe(404);
      });
    });

    describe('the flow: start, upload, complete, download', () => {
      it('a finished local upload is "not scanned" and can be downloaded; the response never carries the storage key', async () => {
        const w = await world();
        const { started, completed } = await uploadFile(w, 'sam', w.draft, 'budget.pdf', 120);
        expect(started.status).toBe(201);
        expect(started.body.upload).toMatchObject({ method: 'PUT', fields: {} });
        expect(started.body.attachment.status).toBe('uploading');
        expect(completed!.status).toBe(200);
        expect(completed!.body.attachment).toMatchObject({ status: 'notScanned', statusLabel: 'Not virus-scanned (local development)', displayName: 'budget.pdf', size: 120, mine: true, downloadable: true });
        expect(JSON.stringify(started.body.attachment) + JSON.stringify(completed!.body)).not.toContain('attachments/');
        expect(JSON.stringify(started.body.attachment)).not.toContain('blobKey');
        const dl = ok(await w.call('attachments.download', 'sam', { params: { id: w.draft, aid: completed!.body.attachment.id } }));
        expect(dl.body.url).toMatch(/^memory:\/\/download\/attachments\//);
        expect(dl.body.fileName).toBe('budget.pdf');
      });

      it('stored keys are made of ids only, never the file name', async () => {
        const w = await world();
        await uploadFile(w, 'sam', w.draft, 'Quarterly-Secret-Plan.pdf');
        for (const u of w.rt.blobs.uploads) {
          expect(u.key).toMatch(new RegExp(`^attachments/${w.draft}/[0-9A-Z]{26}$`));
          expect(u.key.toLowerCase()).not.toContain('secret');
          expect(u.key).not.toContain('.pdf');
        }
        for (const k of w.rt.blobs.objects.keys()) expect(k.toLowerCase()).not.toContain('quarterly');
      });

      it('download links last 5 minutes, and a download name has no path or quote characters', async () => {
        const w = await world();
        const { completed } = await uploadFile(w, 'sam', w.draft, 'a"b.pdf');
        const before = Date.now();
        const dl = ok(await w.call('attachments.download', 'sam', { params: { id: w.draft, aid: completed!.body.attachment.id } }));
        expect(w.rt.blobs.downloads.at(-1)!.expiresInSeconds).toBe(300);
        expect(w.rt.blobs.downloads.at(-1)!.fileName).toBe('a_b.pdf');
        const seconds = (Date.parse(dl.body.expiresAt) - Date.parse(w.rt.deps.clock.now())) / 1000;
        expect(seconds).toBeGreaterThan(280);
        expect(seconds).toBeLessThanOrEqual(300);
        void before;
      });

      it('complete refuses when the bytes never arrived (409), and drops a file that is not the announced size (400)', async () => {
        const w = await world();
        const s = await start(w, 'sam', w.draft, file('a.pdf', 50));
        const aid = s.body.attachment.id as string;
        expect((await w.call('attachments.complete', 'sam', { params: { id: w.draft, aid } })).status).toBe(409);
        const rec = (await w.rt.deps.attachments.get(w.draft, aid))!;
        await w.rt.blobs.writeObject(rec.blobKey, bytes(49), 'application/pdf');
        const r = await w.call('attachments.complete', 'sam', { params: { id: w.draft, aid } });
        expect(r.status).toBe(400);
        expect(await w.rt.deps.attachments.get(w.draft, aid)).toBeNull();
        expect(w.rt.blobs.objects.has(rec.blobKey)).toBe(false);
      });

      it('only the person who started an upload can finish it', async () => {
        const w = await world();
        const s = await start(w, 'bea', w.draft, file('a.pdf', 20));
        const aid = s.body.attachment.id as string;
        w.rt.blobs.upload((await w.rt.deps.attachments.get(w.draft, aid))!.blobKey, bytes(20));
        expect((await w.call('attachments.complete', 'ada', { params: { id: w.draft, aid } })).status).toBe(403);
        expect((await w.call('attachments.complete', 'jamie', { params: { id: w.draft, aid } })).status).toBe(403);
        expect((await w.call('attachments.complete', 'bea', { params: { id: w.draft, aid } })).status).toBe(200);
        // A second call is harmless.
        expect((await w.call('attachments.complete', 'bea', { params: { id: w.draft, aid } })).status).toBe(200);
      });

      it('a file still uploading cannot be downloaded (409) and is listed only for the person uploading it', async () => {
        const w = await world();
        const s = await start(w, 'sam', w.draft, file('a.pdf', 20));
        const aid = s.body.attachment.id as string;
        expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid } })).status).toBe(409);
        expect(ok(await w.call('attachments.list', 'sam', { params: { id: w.draft } })).body.items).toHaveLength(1);
        expect(ok(await w.call('attachments.list', 'bea', { params: { id: w.draft } })).body.items).toHaveLength(0);
      });

      it('lists the files with the limits and what the caller may do; staff files are visible to the submitter', async () => {
        const w = await world();
        await uploadFile(w, 'sam', w.draft, 'mine.pdf');
        await uploadFile(w, 'bea', w.draft, 'staff.txt');
        const r = ok(await w.call('attachments.list', 'sam', { params: { id: w.draft } }));
        expect(r.body.items.map((i: { displayName: string }) => i.displayName)).toEqual(['mine.pdf', 'staff.txt']);
        expect(r.body).toMatchObject({ available: true, scanned: false, limits: { maxFileBytes: 25 * MB, maxFiles: 20, maxTotalBytes: 100 * MB } });
        const [mine, staff] = r.body.items;
        expect(mine).toMatchObject({ mine: true, canRemove: true });
        expect(staff).toMatchObject({ mine: false, canRemove: false, uploadedBy: { name: 'Business analyst' } });
        const asBea = ok(await w.call('attachments.list', 'bea', { params: { id: w.draft } }));
        expect(asBea.body.items.every((i: { canRemove: boolean }) => i.canRemove)).toBe(true);
      });
    });

    describe('who may read and download', () => {
      it('the owner, staff and a routed reviewer can; another submitter and a reviewer of a non-routed domain cannot', async () => {
        const w = await world();
        const { completed } = await uploadFile(w, 'bea', w.review, 'a.pdf');
        const aid = completed!.body.attachment.id as string;
        for (const who of ['sam', 'bea', 'ada', 'dana', 'lena', 'cal']) {
          expect((await w.call('attachments.download', who, { params: { id: w.review, aid } })).status, who).toBe(200);
          expect((await w.call('attachments.list', who, { params: { id: w.review } })).status, who).toBe(200);
        }
        for (const who of ['jamie', 'rae']) {
          expect((await w.call('attachments.download', who, { params: { id: w.review, aid } })).status, who).toBe(403);
          expect((await w.call('attachments.list', who, { params: { id: w.review } })).status, who).toBe(403);
        }
        expect((await w.call('attachments.download', undefined, { params: { id: w.review, aid } })).status).toBe(401);
      });

      it('404 for a file that is not there, after the caller is known to be allowed', async () => {
        const w = await world();
        expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid: 'NOPE' } })).status).toBe(404);
        expect((await w.call('attachments.download', 'jamie', { params: { id: w.draft, aid: 'NOPE' } })).status).toBe(403);
      });
    });

    describe('scanning (the seam for a cloud scanner)', () => {
      const scanned = { scanning: 'external', limits: { maxFileBytes: 25 * MB, maxFiles: 20, maxTotalBytes: 100 * MB } } as const;

      it('a finished upload waits as "scanning"; download needs "clean"; "infected" deletes the bytes', async () => {
        const w = await world({ config: scanned });
        const { completed } = await uploadFile(w, 'sam', w.draft, 'a.pdf');
        const aid = completed!.body.attachment.id as string;
        expect(completed!.body.attachment.status).toBe('scanning');
        const wait = await w.call('attachments.download', 'sam', { params: { id: w.draft, aid } });
        expect(wait.status).toBe(409);
        await applyScanResult(w.rt.deps, w.draft, aid, 'clean');
        expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid } })).status).toBe(200);
        // A second result changes nothing.
        await applyScanResult(w.rt.deps, w.draft, aid, 'infected');
        expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid } })).status).toBe(200);

        const bad = await uploadFile(w, 'sam', w.draft, 'b.pdf');
        const bid = bad.completed!.body.attachment.id as string;
        const key = (await w.rt.deps.attachments.get(w.draft, bid))!.blobKey;
        await applyScanResult(w.rt.deps, w.draft, bid, 'infected');
        expect(w.rt.blobs.objects.has(key)).toBe(false);
        const blocked = await w.call('attachments.download', 'sam', { params: { id: w.draft, aid: bid } });
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.message).toBe('This file was blocked by the virus scan.');
        expect(ok(await w.call('attachments.list', 'sam', { params: { id: w.draft } })).body).toMatchObject({ scanned: true });
      });

      it('"not scanned" is downloadable only where nothing scans', async () => {
        const w = await world({ config: scanned });
        await putRecord(w, w.draft, { id: 'NOTSCANNED00000000000000001', status: 'notScanned' });
        expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid: 'NOTSCANNED00000000000000001' } })).status).toBe(409);
      });
    });

    describe('removing a file', () => {
      it('an analyst removes another person\'s file only with a reason; the bytes go too', async () => {
        const w = await world();
        const { completed } = await uploadFile(w, 'sam', w.draft, 'a.pdf');
        const aid = completed!.body.attachment.id as string;
        const key = (await w.rt.deps.attachments.get(w.draft, aid))!.blobKey;
        const none = await w.call('attachments.remove', 'bea', { params: { id: w.draft, aid } });
        expect(none.status).toBe(409);
        expect(none.body.error.code).toBe('REASON_REQUIRED');
        expect((await w.call('attachments.remove', 'bea', { params: { id: w.draft, aid }, body: { reason: '   ' } })).status).toBe(409);
        const done = await w.call('attachments.remove', 'bea', { params: { id: w.draft, aid }, body: { reason: 'Wrong document.' } });
        expect(done.status).toBe(200);
        expect(w.rt.blobs.objects.has(key)).toBe(false);
        // The row stays, as a notice (see submitterFiles.suite.ts).
        expect(ok(await w.call('attachments.list', 'sam', { params: { id: w.draft } })).body.items.map((i: { status: string }) => i.status)).toEqual(['removed']);
        expect((await w.call('attachments.remove', 'bea', { params: { id: w.draft, aid }, body: { reason: 'Again.' } })).status).toBe(404);
      });

      it('an admin needs a reason too', async () => {
        const w = await world();
        const { completed } = await uploadFile(w, 'sam', w.draft, 'a.pdf');
        const aid = completed!.body.attachment.id as string;
        expect((await w.call('attachments.remove', 'ada', { params: { id: w.draft, aid } })).status).toBe(409);
        expect((await w.call('attachments.remove', 'ada', { params: { id: w.draft, aid }, body: { reason: 'Duplicate.' } })).status).toBe(200);
      });

      it('the owner removes only their own file, with no reason, and not another person\'s', async () => {
        const w = await world();
        const mine = (await uploadFile(w, 'sam', w.draft, 'mine.pdf')).completed!.body.attachment.id as string;
        const staff = (await uploadFile(w, 'bea', w.draft, 'staff.pdf')).completed!.body.attachment.id as string;
        expect((await w.call('attachments.remove', 'sam', { params: { id: w.draft, aid: staff } })).status).toBe(403);
        expect((await w.call('attachments.remove', 'sam', { params: { id: w.draft, aid: mine } })).status).toBe(200);
        expect((await w.call('attachments.remove', 'jamie', { params: { id: w.draft, aid: staff }, body: { reason: 'x' } })).status).toBe(403);
      });

      it('a reviewer removes only their own file, and only before the next stage change', async () => {
        const w = await world();
        const mine = (await uploadFile(w, 'dana', w.review, 'mine.pdf')).completed!.body.attachment.id as string;
        const staff = (await uploadFile(w, 'bea', w.review, 'staff.pdf')).completed!.body.attachment.id as string;
        expect((await w.call('attachments.remove', 'dana', { params: { id: w.review, aid: staff }, body: { reason: 'It is wrong.' } })).status).toBe(403);
        expect((await w.call('attachments.remove', 'rae', { params: { id: w.review, aid: mine }, body: { reason: 'x' } })).status).toBe(403);
        // A file added before the request entered this stage is out of reach once the stage has changed.
        await putRecord(w, w.review, { id: 'EARLIER00000000000000000001', uploadedBy: 'oid-dana', uploadedByName: 'Dana Cho', uploadedAt: '2026-01-01T00:00:00.000Z' });
        const late = await w.call('attachments.remove', 'dana', { params: { id: w.review, aid: 'EARLIER00000000000000000001' } });
        expect(late.status).toBe(409);
        expect(late.body.error.message).toMatch(/until the request moves to the next stage/);
        expect((await w.call('attachments.remove', 'dana', { params: { id: w.review, aid: mine } })).status).toBe(200);
      });
    });

    describe('document kinds (D09)', () => {
      it('a wrong extension for the kind is 415 and lists the extensions the kind accepts', async () => {
        const w = await world();
        const r = await start(w, 'dana', w.review, file('hecvat.pdf', 50, { documentKindId: 'hecvat' }));
        expect(r.status).toBe(415);
        expect(r.body.error.message).toBe('The HECVAT must be Excel (.xlsx). This file is a .pdf file.');
        const c = await start(w, 'bea', w.review, file('contract.xlsx', 50, { documentKindId: 'contract' }));
        expect(c.body.error.message).toBe('The contract must be PDF and Word (.docx). This file is a .xlsx file.');
      });

      it('an unknown kind is 400', async () => {
        const w = await world();
        expect((await start(w, 'bea', w.review, file('a.pdf', 50, { documentKindId: 'nope' }))).status).toBe(400);
      });

      it('one HECVAT completes the requirement of all three domains that name it', async () => {
        const w = await world();
        const before = ok(await w.call('doors.get', 'bea', { params: { id: w.review } })).body.requirements as { requirementId: string; complete: boolean; state: string }[];
        for (const id of ['security.hecvat', 'compliance.hecvat', 'legal.hecvat']) expect(before.find((r) => r.requirementId === id)!.complete, id).toBe(false);
        const up = await uploadFile(w, 'dana', w.review, 'hecvat.xlsx', 200, 'hecvat');
        expect(up.completed!.status).toBe(200);
        expect(up.completed!.body.attachment).toMatchObject({ documentKindId: 'hecvat', status: 'notScanned' });
        const after = ok(await w.call('doors.get', 'bea', { params: { id: w.review } })).body.requirements as { requirementId: string; complete: boolean }[];
        for (const id of ['security.hecvat', 'compliance.hecvat', 'legal.hecvat']) expect(after.find((r) => r.requirementId === id)!.complete, id).toBe(true);
        // Another kind is not completed by it.
        expect(after.find((r) => r.requirementId === 'legal.doc')!.complete).toBe(false);
      });

      it('a file still uploading, or blocked, does not complete a requirement; a clean one does', async () => {
        const w = await world({ config: { scanning: 'external', limits: { maxFileBytes: 25 * MB, maxFiles: 20, maxTotalBytes: 100 * MB } } });
        const done = async () => (ok(await w.call('doors.get', 'bea', { params: { id: w.review } })).body.requirements as { requirementId: string; complete: boolean }[]).find((r) => r.requirementId === 'security.hecvat')!.complete;
        const s = await start(w, 'dana', w.review, file('h.xlsx', 30, { documentKindId: 'hecvat' }));
        expect(await done()).toBe(false);
        const aid = s.body.attachment.id as string;
        w.rt.blobs.upload((await w.rt.deps.attachments.get(w.review, aid))!.blobKey, bytes(30));
        await w.call('attachments.complete', 'dana', { params: { id: w.review, aid } });
        expect(await done()).toBe(false);
        await applyScanResult(w.rt.deps, w.review, aid, 'clean');
        expect(await done()).toBe(true);
        await w.call('attachments.remove', 'bea', { params: { id: w.review, aid }, body: { reason: 'Replace.' } });
        expect(await done()).toBe(false);
      });

      it('a reviewer cannot tag a file for a kind none of their own requirements names, but may attach it plain', async () => {
        const w = await world();
        // Legal's quote requirement belongs to Legal; Security's reviewer may attach plain files in review but not a quote for Legal.
        expect((await start(w, 'dana', w.review, file('q.pdf', 20, { documentKindId: 'quote' }))).status).toBe(403);
        expect((await start(w, 'lena', w.review, file('q.pdf', 20, { documentKindId: 'quote' }))).status).toBe(201);
        expect((await start(w, 'dana', w.review, file('c.pdf', 20))).status).toBe(201);
        expect((await start(w, 'rae', w.review, file('h.xlsx', 20, { documentKindId: 'hecvat' }))).status).toBe(403);
        expect((await start(w, 'jamie', w.review, file('h.xlsx', 20, { documentKindId: 'hecvat' }))).status).toBe(403);
      });

      it('the responsible role may upload a tagged file while its requirement is open, even after the decision; a plain file is refused then', async () => {
        const w = await world();
        const quote = await start(w, 'sam', w.decided, file('quote.pdf', 20, { documentKindId: 'quote' }));
        expect(quote.status).toBe(201);
        expect((await start(w, 'sam', w.decided, file('plain.pdf', 20))).status).toBe(409);
        // A kind whose requirement is not open at this stage gets the base rule, which refuses.
        expect((await start(w, 'sam', w.decided, file('h.xlsx', 20, { documentKindId: 'hecvat' }))).status).toBe(409);
        // Another submitter is never responsible.
        expect((await start(w, 'jamie', w.decided, file('quote.pdf', 20, { documentKindId: 'quote' }))).status).toBe(403);
        // Complete it, and the owner's requirement is done.
        const aid = quote.body.attachment.id as string;
        w.rt.blobs.upload((await w.rt.deps.attachments.get(w.decided, aid))!.blobKey, bytes(20));
        expect((await w.call('attachments.complete', 'sam', { params: { id: w.decided, aid } })).status).toBe(200);
      });

      it('re-tag: the uploader, an analyst or an admin; not another person; a kind must fit the file; null clears', async () => {
        const w = await world();
        const aid = (await uploadFile(w, 'sam', w.draft, 'h.xlsx')).completed!.body.attachment.id as string;
        const retag = (who: string, documentKindId: string | null) => w.call('attachments.retag', who, { params: { id: w.draft, aid }, body: { documentKindId } });
        expect(ok(await retag('sam', 'hecvat')).body.attachment.documentKindId).toBe('hecvat');
        expect((await retag('jamie', null)).status).toBe(403);
        expect((await retag('rae', null)).status).toBe(403);
        const wrong = await retag('bea', 'contract');
        expect(wrong.status).toBe(415);
        expect(wrong.body.error.message).toBe('The contract must be PDF and Word (.docx). This file is a .xlsx file.');
        expect((await retag('bea', 'nope')).status).toBe(400);
        expect((await retag('ada', 'quote')).status).toBe(200);
        expect(ok(await retag('bea', null)).body.attachment.documentKindId).toBeNull();
        expect((await w.call('attachments.retag', undefined, { params: { id: w.draft, aid }, body: { documentKindId: null } })).status).toBe(401);
      });

      it('re-tag by a reviewer is for their own upload only', async () => {
        const w = await world();
        const mine = (await uploadFile(w, 'dana', w.review, 'h.xlsx')).completed!.body.attachment.id as string;
        const theirs = (await uploadFile(w, 'bea', w.review, 'q.xlsx')).completed!.body.attachment.id as string;
        expect((await w.call('attachments.retag', 'dana', { params: { id: w.review, aid: mine }, body: { documentKindId: 'hecvat' } })).status).toBe(200);
        expect((await w.call('attachments.retag', 'dana', { params: { id: w.review, aid: theirs }, body: { documentKindId: 'hecvat' } })).status).toBe(403);
        expect((await w.call('attachments.retag', 'sam', { params: { id: w.review, aid: mine }, body: { documentKindId: 'hecvat' } })).status).toBe(403);
      });

      it('re-tagging moves the requirement: tag a plain file and it completes, clear it and it does not', async () => {
        const w = await world();
        const aid = (await uploadFile(w, 'bea', w.review, 'h.xlsx')).completed!.body.attachment.id as string;
        const sec = async () => (ok(await w.call('doors.get', 'bea', { params: { id: w.review } })).body.requirements as { requirementId: string; complete: boolean }[]).find((r) => r.requirementId === 'security.hecvat')!.complete;
        expect(await sec()).toBe(false);
        await w.call('attachments.retag', 'bea', { params: { id: w.review, aid }, body: { documentKindId: 'hecvat' } });
        expect(await sec()).toBe(true);
        await w.call('attachments.retag', 'bea', { params: { id: w.review, aid }, body: { documentKindId: null } });
        expect(await sec()).toBe(false);
      });
    });

    describe('when attachments are unavailable (D-43)', () => {
      it('uploads are refused in words, and "kept outside the app" completes a requirement only when it is allowed', async () => {
        const w = await world({ attachmentsAvailable: false });
        const r = await start(w, 'bea', w.review, file('h.xlsx', 20, { documentKindId: 'hecvat' }));
        expect(r.status).toBe(503);
        expect(r.body.error.message).toMatch(/switched off/);
        expect(ok(await w.call('attachments.list', 'bea', { params: { id: w.review } })).body.available).toBe(false);
        const state = async (rid: string) => (ok(await w.call('doors.get', 'bea', { params: { id: w.review } })).body.requirements as { requirementId: string; complete: boolean }[]).find((x) => x.requirementId === rid)!.complete;
        // Security allows it, Compliance does not.
        const allowed = await w.call('doors.recordedElsewhere', 'dana', { params: { id: w.review, rid: 'security.hecvat' }, body: { location: 'A made-up shelf', reason: 'No uploads here.', expectedVersion: 0 } });
        expect(allowed.status).toBe(200);
        expect(await state('security.hecvat')).toBe(true);
        const refused = await w.call('doors.recordedElsewhere', 'cal', { params: { id: w.review, rid: 'compliance.hecvat' }, body: { location: 'A made-up shelf', reason: 'No uploads here.', expectedVersion: 0 } });
        expect(refused.status).toBe(409);
        expect(await state('compliance.hecvat')).toBe(false);
      });

      it('GET /api/me reports attachmentsAvailable, true on a local run', async () => {
        const on = await world();
        expect(ok(await on.call('me.get', 'sam')).body.capabilities.attachmentsAvailable).toBe(true);
      });
    });

    describe('privacy and cost', () => {
      it('no log line carries a file name, and the history line names no file', async () => {
        const w = await world();
        const name = 'Zebra-secret-file-name-77.pdf';
        const { completed } = await uploadFile(w, 'sam', w.draft, name);
        const aid = completed!.body.attachment.id as string;
        await w.call('attachments.download', 'sam', { params: { id: w.draft, aid } });
        await w.call('attachments.remove', 'bea', { params: { id: w.draft, aid }, body: { reason: 'Reason-secret-55' } });
        await start(w, 'sam', w.draft, { filename: 'bad-Zebra.exe', contentType: 'text/plain', size: 1 });
        expect(JSON.stringify(w.rt.logger.events)).not.toMatch(/Zebra|Reason-secret/);
        const history = JSON.stringify(ok(await w.call('submissions.history', 'bea', { params: { id: w.draft } })).body);
        expect(history).not.toContain('Zebra');
        expect(history).toContain('attachment.added');
        expect(history).toContain('attachment.removed');
      });

      it('a request type with no door requirements reads no door item for a file', async () => {
        const w = await world();
        let reads = 0;
        const doors = w.rt.deps.doors;
        w.rt.deps.doors = { ...doors, load: async (id: string) => (reads += 1, doors.load(id)) } as typeof doors;
        const r = await uploadFile(w, 'sam', w.innovation, 'a.pdf');
        expect(r.completed!.status).toBe(200);
        ok(await w.call('attachments.list', 'sam', { params: { id: w.innovation } }));
        ok(await w.call('attachments.download', 'sam', { params: { id: w.innovation, aid: r.aid! } }));
        expect(reads).toBe(0);
      });
    });
  });
}
