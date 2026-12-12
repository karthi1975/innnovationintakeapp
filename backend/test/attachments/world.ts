// A world for the attachment tests: the door test type with document kinds and required-document requirements, requests in
// draft, in domain review (routed to Security, Legal and Compliance) and decided, and the people who touch them.
import type { AttachmentConfig, AttachmentDto } from '@intake/shared/api/attachments';
import { LOCAL_ATTACHMENT_CONFIG } from '@intake/shared/api/attachments';
import type { DocumentKind, RequiredDocumentRequirement } from '@intake/shared/definitions/doors';
import type { Definition } from '@intake/shared/definitions/types';
import { legalDoc } from '@intake/shared/engine/workflow/doorsFixture';
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import type { AuthContext, SubmissionAggregate } from '@intake/shared/ports/models';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { doorDefinition, makeDoorRequest, PEOPLE_DOORS, TYPE_ID, publishDoorType } from '../contracts/doors.world.ts';

const person = (id: string, name: string, roles: string[]): AuthContext => ({ oid: `oid-${id}`, email: `${id}@example.test`, name, roles });

export const PEOPLE_ATT: Record<string, AuthContext> = {
  ...PEOPLE_DOORS,
  /** A reviewer of Compliance, which is routed on the review request. */
  cal: person('cal', 'Cal Reyes', ['domain:compliance']),
};

const kinds: DocumentKind[] = [
  { id: 'hecvat', label: 'The HECVAT', description: 'A completed vendor workbook.', acceptedExtensions: ['xlsx'], templateUrl: null, extractor: 'hecvat4', contact: null },
  { id: 'contract', label: 'The contract', description: 'The signed contract.', acceptedExtensions: ['pdf', 'docx'], templateUrl: null, extractor: 'generic', contact: null },
  { id: 'quote', label: 'The quote', description: 'A vendor quote.', acceptedExtensions: ['pdf', 'docx', 'xlsx'], templateUrl: null, extractor: 'generic', contact: null },
];

const docReq = (id: string, domain: string, documentKindId: string, over: Partial<RequiredDocumentRequirement> = {}, settings: Partial<RequiredDocumentRequirement['settings']> = {}): RequiredDocumentRequirement => {
  const base = legalDoc({ responsible: ['reviewer', 'ba'] }) as RequiredDocumentRequirement;
  return { ...base, id, domain, label: `Document ${id}`, documentKindId, settings: { ...base.settings, ...settings }, ...over };
};

export function attachmentDefinition(): Definition {
  const def = doorDefinition();
  return {
    ...def,
    documentKinds: kinds,
    // A third routed domain, so one HECVAT can be shown to satisfy three.
    domains: [...def.domains, { id: 'compliance', label: 'Compliance' }],
    routing: { ...def.routing, rules: [...def.routing.rules, { domain: 'compliance', mode: 'computed', pass: 1, when: { isTrue: { answer: 'basics.usesAI' } }, reason: 'Compliance reviews AI.', reasonNotRouted: 'No AI.', source: 'test' }] },
    doorRequirements: [
      ...(def.doorRequirements ?? []),
      // One HECVAT satisfies all three (ARCH-door-requirements 4.3). Compliance has no fallback; Security does.
      docReq('security.hecvat', 'security', 'hecvat', { allowRecordedElsewhere: true }),
      docReq('compliance.hecvat', 'compliance', 'hecvat', { allowRecordedElsewhere: false }),
      docReq('legal.hecvat', 'legal', 'hecvat', { allowRecordedElsewhere: false }),
      // The owner is responsible, and it is open only once the request is decided.
      docReq('legal.quoteLate', 'legal', 'quote', { allowRecordedElsewhere: false }, { responsible: ['submitter'], openIn: ['decided'] }),
    ],
  };
}

export interface AttachmentWorld {
  rt: TestRuntime;
  call: ReturnType<typeof apiFor>;
  /** In domain review, owned by Sam, routed to Security, Legal and Compliance. */
  review: string;
  /** Sam's draft. */
  draft: string;
  /** Decided, owned by Sam. */
  decided: string;
  /** An Innovation request (no door requirements) owned by Sam, in draft. */
  innovation: string;
}

export async function makeAttachmentWorld(opts: { table?: ItemTable; config?: AttachmentConfig; attachmentsAvailable?: boolean } = {}): Promise<AttachmentWorld> {
  const rt = await buildTestDeps({
    people: PEOPLE_ATT,
    ...(opts.table ? { table: opts.table } : {}),
    attachmentConfig: opts.config ?? LOCAL_ATTACHMENT_CONFIG,
    ...(opts.attachmentsAvailable !== undefined ? { attachmentsAvailable: opts.attachmentsAvailable } : {}),
  });
  await publishDoorType(rt, attachmentDefinition());
  const sam = PEOPLE_ATT['sam']!.oid;
  const review = await makeDoorRequest(rt, sam, {
    domainReviews: [
      { domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' },
      { domain: 'legal', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' },
      { domain: 'compliance', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' },
    ],
  });
  const draft = await makeDoorRequest(rt, sam, { stage: 'draft', domainReviews: [] });
  const decided = await makeDoorRequest(rt, sam, { stage: 'decided', previousStage: 'governance', domainReviews: [{ domain: 'legal', status: 'signedOff', openedAt: '2026-01-05T09:00:00.000Z', closedAt: '2026-01-06T09:00:00.000Z' } as never] });
  const innovation: SubmissionAggregate = (await import('../helpers/aggregates.ts')).makeAggregate({ submitter: { oid: sam, name: 'Sam Ortiz', email: 'sam@example.test' } });
  await rt.deps.submissionWriter.create(innovation, []);
  void TYPE_ID;
  return { rt, call: apiFor(rt.deps), review: review.id, draft: draft.id, decided: decided.id, innovation: innovation.id };
}

export const bytes = (n: number): Uint8Array => new Uint8Array(n).fill(65);

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain',
  png: 'image/png',
};
export const mimeFor = (filename: string): string => MIME[filename.split('.').pop() ?? ''] ?? 'application/octet-stream';

/** The whole flow as the browser does it: start, send the bytes, complete. Returns the final response of `complete`. */
export async function uploadFile(w: AttachmentWorld, who: string, submissionId: string, filename: string, size = 100, documentKindId?: string) {
  const started = await w.call('attachments.start', who, { params: { id: submissionId }, body: { filename, contentType: mimeFor(filename), size, ...(documentKindId ? { documentKindId } : {}) } });
  if (started.status !== 201) return { started, completed: undefined, aid: undefined as string | undefined };
  const aid = started.body.attachment.id as string;
  const rec = (await w.rt.deps.attachments.get(submissionId, aid))!;
  w.rt.blobs.upload(rec.blobKey, bytes(size));
  const completed = await w.call('attachments.complete', who, { params: { id: submissionId, aid } });
  return { started, completed, aid };
}

/** A finished record put in place directly (for rules about time or status that the API alone cannot reach). */
export async function putRecord(w: AttachmentWorld, submissionId: string, over: Partial<AttachmentRecord> & { id: string }): Promise<AttachmentRecord> {
  const rec: AttachmentRecord = {
    submissionId,
    blobKey: `attachments/${submissionId}/${over.id}`,
    displayName: 'synthetic.pdf',
    contentType: 'application/pdf',
    size: 10,
    status: 'notScanned',
    uploadedBy: PEOPLE_ATT['sam']!.oid,
    uploadedByName: 'Sam Ortiz',
    uploadedAt: '2026-01-05T09:30:00.000Z',
    version: 1,
    ...over,
  };
  await w.rt.deps.attachments.put(rec);
  await w.rt.blobs.writeObject(rec.blobKey, bytes(rec.size), rec.contentType);
  return rec;
}

export type { AttachmentDto };
