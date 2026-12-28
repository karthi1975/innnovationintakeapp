/** The words for files: each file's scan status (one table), what a failed step says, and the notices the upload control gives. */
import { NOT_SCANNED_LABEL, type AttachmentStatus } from '@intake/shared/api/attachments';
import { UploadTransferFailed } from '../../services/attachmentService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import type { AppBadgeVariant } from '../common/index.ts';

/** One word table for a file's status. A status is always said in words; the badge colour only repeats it. */
export const STATUS_WORDS: Record<AttachmentStatus, { label: string; variant: AppBadgeVariant; hint?: string }> = {
  uploading: { label: 'Uploading', variant: 'info', hint: 'Keep this page open until the file is added.' },
  scanning: { label: 'Being checked for viruses', variant: 'info', hint: 'You can open it when the check is finished.' },
  clean: { label: 'Ready: no virus found', variant: 'success' },
  infected: { label: 'Blocked by the virus scan', variant: 'danger', hint: 'This file was blocked by the virus scan and cannot be opened. Remove it and add a clean copy.' },
  notScanned: { label: NOT_SCANNED_LABEL, variant: 'warning' },
  removed: { label: 'Removed', variant: 'neutral' },
};

/** How many files a request has, for the count beside "Files": a removed file is only a notice in the list, so it is not one of them. */
export const countedFiles = (files: readonly { status: string }[]): number => files.filter((f) => f.status !== 'removed').length;

export const PHI_UPLOAD_WARNING = 'Do not upload patient information.';

/** Said in place of the upload control when the server has files switched off (D-43). */
export const UPLOADS_OFF_TITLE = 'Files cannot be added here yet.';
export const UPLOADS_OFF_WHY = 'Every file is checked for viruses before it is accepted, and that check is not set up on this site yet.';

/** What went wrong with a server call, in the server's own words when it gave any. */
export function describeAttachmentError(error: unknown): string {
  const f = toApiFailure(error);
  if (f.code === 'CONFLICT') return 'Something changed just now. Look at the files as they are now, and try again.';
  return f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message;
}

/** Why an upload that was accepted by the server did not finish, or the server's refusal. */
export function describeUploadError(error: unknown, fileName: string): string {
  if (error instanceof UploadTransferFailed) return `${fileName} was not added. The upload did not finish. Check your connection and try again.`;
  return `${fileName} was not added. ${describeAttachmentError(error)}`;
}

/** "240 KB" and the like, from bytes; re-exported so rows and the limits line agree. */
export { formatBytes } from '@intake/shared/api/attachments';
