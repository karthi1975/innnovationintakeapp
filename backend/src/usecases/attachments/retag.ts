// Re-tagging a file's document kind (D09, ARCH-door-requirements section 4.3): the uploader, a BA or an Admin.
// The kind's accepted extensions apply as they do at upload. Requirements read the tag, so one HECVAT can complete every door that names it.
import type { AttachmentResponse, RetagAttachmentRequest } from '@intake/shared/api/attachments';
import { intakeRoleInText } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, forbidden, invalid } from '../../http/domainError.ts';
import { loadSubmission } from '../submissions/access.ts';
import { authorizeReadFiles, loadRecord } from './access.ts';
import type { AttachmentDeps } from './deps.ts';
import { mayRetag, toDto } from './dto.ts';
import { checkKindExtension, extensionOfName } from './files.ts';
import { recordFileEvent } from './history.ts';

export async function retagAttachment(deps: AttachmentDeps, actor: AuthContext, id: string, attachmentId: string, input: RetagAttachmentRequest): Promise<AttachmentResponse> {
  const loaded = await loadSubmission(deps, id);
  authorizeReadFiles(actor, loaded);
  const record = await loadRecord(deps, id, attachmentId);
  if (!mayRetag(actor, loaded, record)) throw forbidden(`You can change the kind of a file only if you added it, or you are ${intakeRoleInText(loaded.def) === 'the analyst' ? 'an analyst' : intakeRoleInText(loaded.def)} or admin.`);
  if (record.status === 'uploading') throw new DomainError('REQUIREMENT_UNMET', 'This file is still uploading. Change its kind once it has finished.', { blockedBy: ['This file is still uploading.'] });
  const kindId = input.documentKindId;
  if (kindId !== null) {
    const kind = loaded.def.documentKinds?.find((k) => k.id === kindId);
    if (!kind) throw invalid('That kind of document is not one this request type uses.', { documentKindId: ['Choose one of the listed kinds of document.'] });
    checkKindExtension(kind, extensionOfName(record.displayName));
  }
  const { documentKindId: previous, ...rest } = record;
  const saved = await deps.attachments.update({ ...rest, ...(kindId !== null ? { documentKindId: kindId } : {}) }, record.version);
  await recordFileEvent(deps, actor, loaded, 'attachment.retagged', { attachmentId, ...(previous !== undefined ? { from: previous } : {}), to: kindId });
  return { attachment: toDto(saved, actor, loaded, deps.attachmentConfig) };
}
