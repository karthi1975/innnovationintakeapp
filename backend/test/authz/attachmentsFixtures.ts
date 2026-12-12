// Records and request pieces the route sweep needs for the attachment routes (T25, D09). They all use the sweep's request in
// domain review, routed to Security only, so the reviewer of Legal is "a reviewer of a domain that is not routed". Each persona
// gets files of their own, so a write by one persona never spends another persona's state.
import { PERSONAS, type Persona } from '@intake/shared/policy/matrix';
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import type { TestRuntime } from '../helpers/deps.ts';
import { SWEEP_PEOPLE, type Fixtures } from './routeSweep.ts';

type Own = Partial<Record<Persona, string>>;
export interface AttachmentSweepWorld {
  /** The request in domain review. */
  id: string;
  /** A finished, not-scanned file added by the owner (for list and download). */
  shared: string;
  /** Per persona: a file that persona added and has not finished / has finished. */
  uploading: Own;
  finished: Own;
  /** Per persona: a finished file that persona added, for the re-tag route (the remove route spends `finished`). */
  tagged: Own;
}

const idFor = (kind: string, persona: string): string => `SWEEP${kind}${persona}`.toUpperCase().replace(/[^A-Z0-9]/g, '').padEnd(26, '0').slice(0, 26);

export async function attachmentsSweepSetup(rt: TestRuntime, requestId: string): Promise<AttachmentSweepWorld> {
  const put = async (id: string, oid: string, status: AttachmentRecord['status']): Promise<string> => {
    const rec: AttachmentRecord = {
      id,
      submissionId: requestId,
      blobKey: `attachments/${requestId}/${id}`,
      displayName: 'sweep.pdf',
      contentType: 'application/pdf',
      size: 10,
      status,
      uploadedBy: oid,
      uploadedByName: 'Sweep person',
      uploadedAt: '2026-01-05T09:30:00.000Z',
      ...(status === 'uploading' ? { ttl: Math.floor(Date.parse('2030-01-01T00:00:00.000Z') / 1000) } : {}),
      version: 1,
    };
    await rt.deps.attachments.put(rec);
    await rt.blobs.writeObject(rec.blobKey, new Uint8Array(10), rec.contentType);
    return id;
  };
  const shared = await put(idFor('SHARED', 'owner'), SWEEP_PEOPLE.submitterOwn.oid, 'notScanned');
  const uploading: Own = {};
  const finished: Own = {};
  const tagged: Own = {};
  // Only the personas who can act on a file need their own (the others are refused before any file is looked up), which keeps the
  // request under its 20-file limit.
  for (const persona of PERSONAS) {
    if (persona === 'unauthenticated' || persona === 'submitterOther' || persona === 'reviewerOtherDomain') continue;
    uploading[persona] = await put(idFor('UP', persona), SWEEP_PEOPLE[persona].oid, 'uploading');
    finished[persona] = await put(idFor('DONE', persona), SWEEP_PEOPLE[persona].oid, 'notScanned');
    tagged[persona] = await put(idFor('TAG', persona), SWEEP_PEOPLE[persona].oid, 'notScanned');
  }
  return { id: requestId, shared, uploading, finished, tagged };
}

const json = (o: unknown): string => JSON.stringify(o);
const mine = (own: Own, p: Persona): string => own[p] ?? 'NOPE';

export const attachmentsFixtures: Fixtures<AttachmentSweepWorld> = {
  'attachments.list': (_p, w) => ({ pathParameters: { id: w.id } }),
  'attachments.start': (_p, w) => ({ pathParameters: { id: w.id }, body: json({ filename: 'sweep.pdf', contentType: 'application/pdf', size: 10 }) }),
  'attachments.complete': (p, w) => ({ pathParameters: { id: w.id, aid: mine(w.uploading, p) } }),
  'attachments.download': (_p, w) => ({ pathParameters: { id: w.id, aid: w.shared } }),
  'attachments.remove': (p, w) => ({ pathParameters: { id: w.id, aid: mine(w.finished, p) }, body: json({ reason: 'Sweep reason.' }) }),
  'attachments.retag': (p, w) => ({ pathParameters: { id: w.id, aid: mine(w.tagged, p) }, body: json({ documentKindId: null }) }),
};

/**
 * The exact status of every conditional cell. The owner is refused with 409 where the request is with reviewers (they may attach
 * only while it is with them); the staff and the reviewer of the routed domain succeed; the reviewer of Legal (not routed) is 403 throughout.
 */
export const attachmentsExpected: Record<string, Partial<Record<Persona, number>>> = {
  'attachments.list': { reviewerOwnDomain: 200 },
  'attachments.start': { submitterOwn: 409, ba: 201, reviewerOwnDomain: 201, admin: 201 },
  'attachments.complete': { submitterOwn: 409, ba: 200, reviewerOwnDomain: 200, admin: 200 },
  'attachments.download': { reviewerOwnDomain: 200 },
  'attachments.remove': { submitterOwn: 200, ba: 200, reviewerOwnDomain: 200, admin: 200 },
  'attachments.retag': { submitterOwn: 200, reviewerOwnDomain: 200 },
};
