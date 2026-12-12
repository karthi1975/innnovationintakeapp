// What the request's owner reads about files (QA findings 1, 6, 7): the same list on the request page and in the Files list, no
// uploader id, a label for who added it, and a visible row where a file was removed. One suite, on the in-memory table and DynamoDB Local.
import { afterEach, describe, expect, it } from 'vitest';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { ok } from '../workspace/world.ts';
import { PEOPLE_ATT, makeAttachmentWorld, uploadFile, type AttachmentWorld } from './world.ts';

interface Env {
  table: () => Promise<{ table?: ItemTable; dispose: () => Promise<void> }>;
}

export function runSubmitterFilesSuite(name: string, env: Env): void {
  describe(`What the owner reads about files: ${name}`, () => {
    let dispose: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await dispose?.();
      dispose = undefined;
    });
    async function world(): Promise<AttachmentWorld> {
      const made = await env.table();
      dispose = made.dispose;
      return makeAttachmentWorld({ ...(made.table ? { table: made.table } : {}) });
    }
    const view = async (w: AttachmentWorld, who: string, id: string) => ok(await w.call('submissions.get', who, { params: { id } })).body.view;
    const items = async (w: AttachmentWorld, who: string, id: string) => ok(await w.call('attachments.list', who, { params: { id } })).body.items as Record<string, unknown>[];

    it('finding 1: the request response lists exactly the files the Files list shows, with status in words and the kind of document', async () => {
      const w = await world();
      await uploadFile(w, 'sam', w.draft, 'mine.pdf');
      await uploadFile(w, 'bea', w.draft, 'quote.xlsx', 100, 'quote');
      const listed = await items(w, 'sam', w.draft);
      const files = (await view(w, 'sam', w.draft)).attachments as { displayName: string; statusLabel: string; documentKind?: string }[];
      expect(files.length).toBeGreaterThan(1);
      expect(files.map((f) => f.displayName)).toEqual(listed.map((l) => l['displayName']));
      expect(files.map((f) => f.statusLabel)).toEqual(listed.map((l) => l['statusLabel']));
      expect(files.find((f) => f.displayName === 'quote.xlsx')?.documentKind).toBe('The quote');
      expect(files.find((f) => f.displayName === 'mine.pdf')?.documentKind).toBeUndefined();
    });

    it('finding 6: the owner never receives the uploader id; staff keep it. A label says who added each file', async () => {
      const w = await world();
      await uploadFile(w, 'sam', w.draft, 'mine.pdf');
      await uploadFile(w, 'bea', w.draft, 'staff.txt');
      await uploadFile(w, 'ada', w.draft, 'admin.txt');
      const asSam = ok(await w.call('attachments.list', 'sam', { params: { id: w.draft } })).body;
      const page = ok(await w.call('submissions.get', 'sam', { params: { id: w.draft } })).body;
      for (const who of ['sam', 'bea', 'ada']) {
        expect(JSON.stringify(asSam)).not.toContain(PEOPLE_ATT[who]!.oid);
        expect(JSON.stringify(page)).not.toContain(PEOPLE_ATT[who]!.oid);
      }
      expect(asSam.items.map((i: { uploadedBy: { name: string } }) => i.uploadedBy.name)).toEqual(['You', 'Business analyst', 'Administrator']);
      expect(page.view.attachments.map((a: { uploadedBy: string }) => a.uploadedBy)).toEqual(['You', 'Business analyst', 'Administrator']);
      const asBea = await items(w, 'bea', w.draft);
      expect(asBea[1]).toMatchObject({ uploadedBy: { oid: PEOPLE_ATT['bea']!.oid, name: 'Bea Lin' } });
    });

    it('finding 11: the list carries the kinds of document of the request type, so a file can be re-tagged on screen', async () => {
      const w = await world();
      const { completed } = await uploadFile(w, 'sam', w.draft, 'notes.pdf');
      const body = ok(await w.call('attachments.list', 'sam', { params: { id: w.draft } })).body;
      expect(body.kinds.map((k: { id: string }) => k.id)).toEqual(['hecvat', 'contract', 'quote']);
      expect(body.kinds[0]).toEqual({ id: 'hecvat', label: 'The HECVAT', acceptedExtensions: ['xlsx'] });
      expect(body.items[0]).toMatchObject({ canRetag: true });
      const aid = completed!.body.attachment.id as string;
      const done = ok(await w.call('attachments.retag', 'sam', { params: { id: w.draft, aid }, body: { documentKindId: 'contract' } }));
      expect(done.body.attachment.documentKindId).toBe('contract');
    });

    it('finding 6: a reviewer\'s file reads as "<IT domain> reviewer" to the owner', async () => {
      const w = await world();
      await uploadFile(w, 'dana', w.review, 'note.txt');
      const rows = await items(w, 'sam', w.review);
      expect(rows.map((r) => (r['uploadedBy'] as { name: string }).name)).toEqual(['Security reviewer']);
      expect(JSON.stringify(rows)).not.toContain(PEOPLE_ATT['dana']!.oid);
    });

    it('finding 7: a removed file leaves a row for staff (role, date, reason, no download) and a bare notice for the owner; the bytes are gone', async () => {
      const w = await world();
      const { completed } = await uploadFile(w, 'sam', w.draft, 'secret-plan.pdf');
      const aid = completed!.body.attachment.id as string;
      const key = (await w.rt.deps.attachments.get(w.draft, aid))!.blobKey;
      ok(await w.call('attachments.remove', 'bea', { params: { id: w.draft, aid }, body: { reason: 'Wrong document.' } }));
      expect(w.rt.blobs.objects.has(key)).toBe(false);

      const [staffRow] = await items(w, 'bea', w.draft);
      expect(staffRow).toMatchObject({ id: aid, status: 'removed', downloadable: false, canRemove: false, canRetag: false, removal: { by: 'Business analyst', reason: 'Wrong document.' } });
      expect((staffRow!['removal'] as { at: string }).at).toMatch(/^\d{4}-\d\d-\d\dT/);

      const [ownerRow] = await items(w, 'sam', w.draft);
      expect(ownerRow).toMatchObject({ id: aid, status: 'removed', statusLabel: 'A file was removed', downloadable: false, canRemove: false, displayName: 'A file was removed' });
      expect(ownerRow!['removal']).toEqual({ at: (staffRow!['removal'] as { at: string }).at });
      expect(JSON.stringify([ownerRow])).not.toContain('Wrong document');
      expect(JSON.stringify([ownerRow])).not.toContain('secret-plan');
      expect(JSON.stringify([ownerRow])).not.toContain('Business analyst');
      const mine = (await view(w, 'sam', w.draft)).attachments as { status: string; statusLabel: string; downloadable: boolean }[];
      expect(mine).toEqual([expect.objectContaining({ status: 'removed', statusLabel: 'A file was removed', downloadable: false })]);

      expect((await w.call('attachments.download', 'bea', { params: { id: w.draft, aid } })).status).toBe(404);
      // A removed file no longer counts toward the limits or the files of the request.
      const again = await uploadFile(w, 'sam', w.draft, 'next.pdf');
      expect(again.started.status).toBe(201);
    });
  });
}
