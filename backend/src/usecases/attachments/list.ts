// The files of a request, for anyone who may read it. An unfinished upload is shown only to the person who started it.
import type { AttachmentDto, ListAttachmentsResponse } from '@intake/shared/api/attachments';
import type { AuthContext } from '@intake/shared/ports/models';
import { can, intakeRoleLabel } from '@intake/shared/policy/index';
import { loadSubmission, type LoadedSubmission } from '../submissions/access.ts';
import { authorizeReadFiles } from './access.ts';
import type { AttachmentDeps } from './deps.ts';
import { limitsView, toDto } from './dto.ts';

/** The files this person may see on the request: the one list the Files screen and the owner's request page both come from. */
export async function visibleFiles(deps: Pick<AttachmentDeps, 'attachments' | 'clock' | 'attachmentConfig'>, actor: AuthContext, loaded: LoadedSubmission): Promise<AttachmentDto[]> {
  const all = await deps.attachments.listBySubmission(loaded.ws.id);
  // The clock is read only when an unfinished upload has to be judged against it.
  const nowSeconds = all.some((a) => a.status === 'uploading') ? Math.floor(Date.parse(deps.clock.now()) / 1000) : 0;
  const records = all.filter((a) => (a.status === 'uploading' ? a.uploadedBy === actor.oid && (a.ttl ?? 0) > nowSeconds : true));
  return records.map((r) => toDto(r, actor, loaded, deps.attachmentConfig));
}

export async function listAttachments(deps: AttachmentDeps, actor: AuthContext, id: string): Promise<ListAttachmentsResponse> {
  const loaded = await loadSubmission(deps, id);
  authorizeReadFiles(actor, loaded);
  return {
    items: await visibleFiles(deps, actor, loaded),
    kinds: (loaded.def.documentKinds ?? []).map((k) => ({ id: k.id, label: k.label, acceptedExtensions: [...k.acceptedExtensions] })),
    canAdd: deps.capabilities.attachmentsAvailable && can('attachFile', actor, { def: loaded.def, submission: loaded.ws }).allowed,
    limits: limitsView(deps.attachmentConfig),
    available: deps.capabilities.attachmentsAvailable,
    scanned: deps.attachmentConfig.scanning !== 'none',
    intakeRole: intakeRoleLabel(loaded.def),
  };
}
