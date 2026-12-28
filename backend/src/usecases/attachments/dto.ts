// The record as one person sees it: no storage key, and what they may do with it now.
import { ATTACHMENT_TYPES, REMOVED_FOR_OWNER, STATUS_LABEL, allowedTypesInWords, type AttachmentConfig, type AttachmentDto, type AttachmentLimitsView } from '@intake/shared/api/attachments';
import { can, shownRoleLabel } from '@intake/shared/policy/index';
import type { AttachmentRecord, AttachmentStatus } from '@intake/shared/ports/attachments';
import type { AuthContext } from '@intake/shared/ports/models';
import type { LoadedSubmission } from '../submissions/access.ts';
import { audienceFor } from '../submissions/access.ts';
import { policyAttachment } from './access.ts';

export { STATUS_LABEL };

/** Whether the bytes may be handed out: checked clean, or (only where nothing scans, the local run) not scanned. */
export const mayDownloadStatus = (status: AttachmentStatus, config: AttachmentConfig): boolean => status === 'clean' || (status === 'notScanned' && config.scanning === 'none');

/** May this person re-tag it? A reviewer's own upload is judged against each domain they cover. */
export function mayRetag(actor: AuthContext, loaded: LoadedSubmission, r: AttachmentRecord): boolean {
  const ctx = { def: loaded.def, submission: loaded.ws, attachment: policyAttachment(r) };
  if (can('retagAttachment', actor, ctx).allowed) return true;
  return actor.roles.some((role) => role.startsWith('domain:') && can('retagAttachment', actor, { ...ctx, domain: role.slice('domain:'.length) }).allowed);
}

/** Who added it, for this reader: staff read the person; the owner reads "You" or a role, never a name or an id. */
function uploaderFor(r: AttachmentRecord, actor: AuthContext, ownerView: boolean, def: LoadedSubmission['def']): AttachmentDto['uploadedBy'] {
  if (!ownerView) return { oid: r.uploadedBy, name: r.uploadedByName ?? '' };
  return { name: r.uploadedBy === actor.oid ? 'You' : shownRoleLabel(def, r.uploadedByRole ?? 'Staff') };
}

export function toDto(r: AttachmentRecord, actor: AuthContext, loaded: LoadedSubmission, config: AttachmentConfig): AttachmentDto {
  const ownerView = audienceFor(actor, loaded.ws) === 'submitter';
  if (r.status === 'removed') {
    // The row stays so nobody wonders where a file went. The owner reads the date only; staff also read who (a role) and why.
    const at = r.removal?.at ?? r.uploadedAt;
    return {
      id: r.id,
      displayName: ownerView ? REMOVED_FOR_OWNER : r.displayName,
      contentType: r.contentType,
      size: r.size,
      status: 'removed',
      statusLabel: ownerView ? REMOVED_FOR_OWNER : STATUS_LABEL.removed,
      documentKindId: ownerView ? null : r.documentKindId ?? null,
      uploadedBy: uploaderFor(r, actor, ownerView, loaded.def),
      uploadedAt: r.uploadedAt,
      mine: r.uploadedBy === actor.oid,
      downloadable: false,
      canRemove: false,
      reasonRequired: false,
      canRetag: false,
      removal: ownerView ? { at } : { at, by: shownRoleLabel(loaded.def, r.removal?.byRole ?? 'Staff'), ...(r.removal?.reason !== undefined ? { reason: r.removal.reason } : {}) },
    };
  }
  const ctx = { def: loaded.def, submission: loaded.ws, attachment: policyAttachment(r), reason: 'x' };
  const { reason: _none, ...noReason } = ctx;
  void _none;
  const withoutReason = can('removeAttachment', actor, noReason);
  const canRemove = r.status !== 'uploading' && can('removeAttachment', actor, ctx).allowed;
  return {
    id: r.id,
    displayName: r.displayName,
    contentType: r.contentType,
    size: r.size,
    status: r.status,
    statusLabel: config.statusLabels?.[r.status] ?? STATUS_LABEL[r.status],
    documentKindId: r.documentKindId ?? null,
    uploadedBy: uploaderFor(r, actor, ownerView, loaded.def),
    uploadedAt: r.uploadedAt,
    mine: r.uploadedBy === actor.oid,
    downloadable: mayDownloadStatus(r.status, config),
    canRemove,
    reasonRequired: canRemove && !withoutReason.allowed && withoutReason.code === 'REASON_REQUIRED',
    canRetag: r.status !== 'uploading' && mayRetag(actor, loaded, r),
  };
}

export function limitsView(config: AttachmentConfig): AttachmentLimitsView {
  return { ...config.limits, allowedExtensions: ATTACHMENT_TYPES.map((t) => t.ext), allowedInWords: allowedTypesInWords() };
}
