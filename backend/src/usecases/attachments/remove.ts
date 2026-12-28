// Removing a file (D-42): a BA or Admin can remove any file, with a reason; anyone else only their own, before the next stage change.
import type { RemoveAttachmentRequest, RemoveAttachmentResponse } from '@intake/shared/api/attachments';
import type { AuthContext } from '@intake/shared/ports/models';
import { audienceFor, authorize, loadSubmission } from '../submissions/access.ts';
import { intakeRoleLabel, roleLabelOf } from '@intake/shared/policy/index';
import { authorizeReadFiles, loadRecord, policyAttachment, routedDomains } from './access.ts';
import type { AttachmentDeps } from './deps.ts';
import { recordFileEvent } from './history.ts';

export async function removeAttachment(deps: AttachmentDeps, actor: AuthContext, id: string, attachmentId: string, input: RemoveAttachmentRequest = {}): Promise<RemoveAttachmentResponse> {
  const loaded = await loadSubmission(deps, id);
  authorizeReadFiles(actor, loaded);
  const record = await loadRecord(deps, id, attachmentId);
  const reason = input.reason?.trim();
  authorize('removeAttachment', actor, { def: loaded.def, submission: loaded.ws, attachment: policyAttachment(record), reason });
  // The record stays as a row ("Removed by <role> on <date>"); the bytes do not.
  const byRole = audienceFor(actor, loaded.ws) === 'submitter' ? 'Submitter' : roleLabelOf(actor.roles, loaded.def.domains, routedDomains(loaded), intakeRoleLabel(loaded.def));
  await deps.attachments.update({ ...record, status: 'removed', removal: { at: deps.clock.now(), byRole, ...(reason !== undefined && reason !== '' ? { reason } : {}) } }, record.version);
  try {
    await deps.blobs.delete(record.blobKey);
  } catch {
    // The record is gone, so the file can no longer be reached; an orphaned object is swept by the store's own expiry.
  }
  await recordFileEvent(deps, actor, loaded, 'attachment.removed', { attachmentId, size: record.size, ...(record.documentKindId !== undefined ? { documentKindId: record.documentKindId } : {}) }, reason);
  return { removed: true, id: attachmentId };
}
