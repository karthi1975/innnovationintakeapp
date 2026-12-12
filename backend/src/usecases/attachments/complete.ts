// Step 2 of an upload: the bytes are there. Check them against what was announced, then scan (or, where nothing scans, mark not scanned).
import type { AttachmentResponse } from '@intake/shared/api/attachments';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, forbidden, invalid } from '../../http/domainError.ts';
import { loadSubmission } from '../submissions/access.ts';
import { authorizeReadFiles, authorizeUpload, loadRecord } from './access.ts';
import type { AttachmentDeps } from './deps.ts';
import { toDto } from './dto.ts';
import { recordFileEvent } from './history.ts';

export async function completeAttachment(deps: AttachmentDeps, actor: AuthContext, id: string, attachmentId: string): Promise<AttachmentResponse> {
  const loaded = await loadSubmission(deps, id);
  // Who may see the request first: anyone else is 403 whether or not the file exists.
  authorizeReadFiles(actor, loaded);
  const record = await loadRecord(deps, id, attachmentId);
  // The person who may still add this file (same rule as starting it), and only the one who started it.
  await authorizeUpload(deps, actor, loaded, record.documentKindId);
  if (record.uploadedBy !== actor.oid) throw forbidden('Only the person who started this upload can finish it.');
  if (record.status !== 'uploading') return { attachment: toDto(record, actor, loaded, deps.attachmentConfig) };

  const object = await deps.blobs.head(record.blobKey);
  if (!object) throw new DomainError('REQUIREMENT_UNMET', 'The file has not arrived yet. Try uploading it again.', { blockedBy: ['The file has not arrived yet. Try uploading it again.'] });
  if (object.size !== record.size) {
    // Not what was announced: drop both so nothing half-checked stays around.
    await deps.blobs.delete(record.blobKey);
    await deps.attachments.remove(id, attachmentId);
    throw invalid('The file that arrived is not the size you said. It was not kept. Try again.', { size: ['The file that arrived is not the size you said.'] });
  }
  // The seam for a cloud scanner: with `scanning: 'external'` the file waits as `scanning` until `applyScanResult` sets clean or infected.
  const status = deps.attachmentConfig.scanning === 'none' ? 'notScanned' : 'scanning';
  const { ttl: _ttl, ...rest } = record;
  void _ttl;
  const saved = await deps.attachments.update({ ...rest, status }, record.version);
  await deps.blobs.tag(record.blobKey, { state: status });
  await recordFileEvent(deps, actor, loaded, 'attachment.added', { attachmentId, size: record.size, ...(record.documentKindId !== undefined ? { documentKindId: record.documentKindId } : {}) });
  // Ask once, after the file is saved as `scanning`. A scanner that cannot be reached leaves the file waiting; it does not undo the upload.
  if (status === 'scanning') await deps.scanner?.requestScan({ submissionId: id, attachmentId, blobKey: record.blobKey }).catch(() => undefined);
  return { attachment: toDto(saved, actor, loaded, deps.attachmentConfig) };
}
