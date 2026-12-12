// QA finding N1: a confirmed score is judged on the documents it could READ (clean, or not scanned where nothing scans), not on
// each file's status. A file that is not readable before and after (still checking, then blocked) changes nothing for the score.
import { describe, expect, it } from 'vitest';
import type { DocumentKind } from '@intake/shared/definitions/doors';
import type { Definition } from '@intake/shared/definitions/types';
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import { ask, inDomainReview, makeStaffWorld, ok, type StaffWorld } from './staffWorld.ts';

const kinds = [{ id: 'hecvat', label: 'HECVAT', description: 'A vendor workbook.', acceptedExtensions: ['txt'], templateUrl: null, extractor: 'generic', contact: null }] as unknown as DocumentKind[];

async function world(): Promise<StaffWorld> {
  const w = await makeStaffWorld();
  const base = w.def;
  const def = { ...base, documentKinds: kinds, aiTasks: base.aiTasks.map((c) => (c.kind === 'domainScore' ? { ...c, documentKindIds: ['hecvat'] } : c)) } as unknown as Definition;
  await w.rt.deps.definitionStore.publish('innovation', def, base.version, 'Scanning test.', 'system:test');
  return w;
}

const score = async (w: StaffWorld, id: string) => ok(await w.call('scores.get', 'dana', { params: { id, domain: 'security' } })).body;
async function confirmScore(w: StaffWorld, id: string): Promise<void> {
  ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
  const v = await score(w, id);
  ok(await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: v.draft.suggestionId, decision: 'accept', expectedVersion: v.version } }));
}
let n = 0;
async function attach(w: StaffWorld, id: string, status: AttachmentRecord['status']): Promise<string> {
  n += 1;
  const rid = `ATS${String(n).padStart(23, '0')}`;
  await w.rt.deps.attachments.put({ id: rid, submissionId: id, blobKey: `attachments/${id}/${rid}`, displayName: 'notes.txt', contentType: 'text/plain', size: 5, status, uploadedBy: 'oid-sam', uploadedByName: 'Sam Ortiz', uploadedAt: '2026-01-05T09:30:00.000Z', version: 1, documentKindId: 'hecvat' });
  return rid;
}
async function setStatus(w: StaffWorld, id: string, rid: string, status: AttachmentRecord['status']): Promise<void> {
  const rec = (await w.rt.deps.attachments.listBySubmission(id)).find((a) => a.id === rid)!;
  await w.rt.deps.attachments.update({ ...rec, status }, rec.version);
}

describe('a confirmed score depends on the documents it could read, not on file status (N1)', () => {
  it('a file still being checked is not an input: adding one, or the check ending in a block, does not flag the score', async () => {
    const w = await world();
    const id = await inDomainReview(w);
    await confirmScore(w, id);
    const checking = await attach(w, id, 'scanning');
    expect((await score(w, id)).confirmed.outdated).toBe(false);
    await setStatus(w, id, checking, 'infected');
    expect((await score(w, id)).confirmed.outdated).toBe(false);
  });

  it('a file that becomes readable after the confirmation is a new document and flags the score; so does a readable one lost or removed', async () => {
    const w = await world();
    const id = await inDomainReview(w);
    const checking = await attach(w, id, 'scanning');
    const kept = await attach(w, id, 'clean');
    await confirmScore(w, id);
    expect((await score(w, id)).confirmed.outdated).toBe(false);
    await setStatus(w, id, checking, 'clean');
    expect((await score(w, id)).confirmed.outdated).toBe(true);
    await confirmScore(w, id);
    expect((await score(w, id)).confirmed.outdated).toBe(false);
    await setStatus(w, id, kept, 'removed');
    expect((await score(w, id)).confirmed.outdated).toBe(true);
  });
});
