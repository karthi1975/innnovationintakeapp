// The one place a scan result is applied (ARCH ADR-13, Flow 3). The cloud scanner's Lambda (a later task) calls this with the
// outcome; nothing else sets `clean` or `infected`. An infected file's bytes are deleted at once.
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import type { AttachmentStore, BlobStore } from '@intake/shared/ports/attachments';

export type ScanOutcome = 'clean' | 'infected';

export async function applyScanResult(deps: { attachments: AttachmentStore; blobs: BlobStore }, submissionId: string, attachmentId: string, outcome: ScanOutcome): Promise<AttachmentRecord | null> {
  const record = await deps.attachments.get(submissionId, attachmentId);
  // Only a file that is waiting for a result takes one; a repeated or late event changes nothing.
  if (!record || record.status !== 'scanning') return record;
  const saved = await deps.attachments.update({ ...record, status: outcome }, record.version);
  if (outcome === 'infected') await deps.blobs.delete(record.blobKey);
  else await deps.blobs.tag(record.blobKey, { state: 'clean' });
  return saved;
}
