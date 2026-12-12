// A short-lived link to the bytes (ARCH Flow 4). The read rule is checked again here; the file must be checked clean, or
// "not scanned" where nothing scans (the local run).
import { ATTACHMENT_LINK_SECONDS, type DownloadAttachmentResponse } from '@intake/shared/api/attachments';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import { loadSubmission } from '../submissions/access.ts';
import { authorizeReadFiles, loadRecord } from './access.ts';
import type { AttachmentDeps } from './deps.ts';
import { mayDownloadStatus } from './dto.ts';
import { safeDownloadName } from './files.ts';

const unavailable = (message: string): DomainError => new DomainError('REQUIREMENT_UNMET', message, { blockedBy: [message] });

export async function downloadAttachment(deps: AttachmentDeps, actor: AuthContext, id: string, attachmentId: string): Promise<DownloadAttachmentResponse> {
  const loaded = await loadSubmission(deps, id);
  authorizeReadFiles(actor, loaded);
  const record = await loadRecord(deps, id, attachmentId);
  if (!mayDownloadStatus(record.status, deps.attachmentConfig)) {
    throw unavailable(
      record.status === 'infected'
        ? 'This file was blocked by the virus scan.'
        : record.status === 'notScanned'
          ? 'This file has not been checked for viruses, so it cannot be downloaded here.'
          : record.status === 'scanning'
            ? 'This file is still being checked for viruses. Try again in a moment.'
            : 'This file is not ready yet. It is still being uploaded.',
    );
  }
  if (!(await deps.blobs.head(record.blobKey))) throw notFound('That file is no longer there.');
  const fileName = safeDownloadName(record.displayName);
  const url = await deps.blobs.createDownloadUrl(record.blobKey, fileName, ATTACHMENT_LINK_SECONDS);
  return { url, fileName, expiresAt: new Date(Date.parse(deps.clock.now()) + ATTACHMENT_LINK_SECONDS * 1000).toISOString() };
}
