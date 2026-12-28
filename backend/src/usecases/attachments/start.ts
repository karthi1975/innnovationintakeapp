// Step 1 of an upload (ARCH "Attachments", Flow 1): check who and what, make the record as `uploading`, hand back where to send the bytes.
import { ATTACHMENT_UPLOAD_SECONDS, type StartAttachmentRequest, type StartAttachmentResponse } from '@intake/shared/api/attachments';
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { audienceFor, loadSubmission } from '../submissions/access.ts';
import { intakeRoleLabel, roleLabelOf } from '@intake/shared/policy/index';
import { authorizeUpload, routedDomains } from './access.ts';
import type { AttachmentDeps } from './deps.ts';
import { toDto } from './dto.ts';
import { withRequestLock } from './requestLock.ts';
import { checkKindExtension, checkLimits, checkType, extensionOfName } from './files.ts';

export const OFF_MESSAGE = 'Attaching files is switched off here because files cannot be checked for viruses yet. Keep the file where it is and say where, if the requirement allows it.';

export async function startAttachment(deps: AttachmentDeps, actor: AuthContext, id: string, input: StartAttachmentRequest): Promise<StartAttachmentResponse> {
  const loaded = await loadSubmission(deps, id);
  const kindId = input.documentKindId ?? undefined;
  // Who first: a wrong person is 403 whatever the file is, and a wrong time is 409.
  await authorizeUpload(deps, actor, loaded, kindId);
  if (!deps.capabilities.attachmentsAvailable) throw new DomainError('SERVICE_UNAVAILABLE', OFF_MESSAGE);

  const filename = input.filename.trim();
  if (filename === '') throw invalid('Choose a file.', { filename: ['Choose a file.'] });
  const ext = checkType(filename, input.contentType);
  if (kindId !== undefined) {
    const kind = loaded.def.documentKinds?.find((k) => k.id === kindId);
    if (!kind) throw invalid('That kind of document is not one this request type uses.', { documentKindId: ['Choose one of the listed kinds of document.'] });
    checkKindExtension(kind, extensionOfName(filename) ?? ext);
  }
  const nowMs = Date.parse(deps.clock.now());
  const nowSeconds = Math.floor(nowMs / 1000);

  const attachmentId = deps.ids.ulid();
  // The key is ids only. The file name is display metadata and never part of where the bytes live.
  const record: AttachmentRecord = {
    id: attachmentId,
    submissionId: id,
    blobKey: `attachments/${id}/${attachmentId}`,
    displayName: filename,
    contentType: input.contentType.split(';')[0]!.trim().toLowerCase(),
    size: input.size,
    status: 'uploading',
    uploadedBy: actor.oid,
    uploadedByName: actor.name,
    uploadedByRole: audienceFor(actor, loaded.ws) === 'submitter' ? 'Submitter' : roleLabelOf(actor.roles, loaded.def.domains, routedDomains(loaded), intakeRoleLabel(loaded.def)),
    uploadedAt: deps.clock.now(),
    ttl: nowSeconds + ATTACHMENT_UPLOAD_SECONDS,
    version: 1,
    ...(kindId !== undefined ? { documentKindId: kindId } : {}),
  };
  const target = await withRequestLock(id, async () => {
    checkLimits(deps.attachmentConfig, await deps.attachments.listBySubmission(id), input.size, nowSeconds);
    const made = await deps.blobs.createUpload(record.blobKey, { contentType: record.contentType, maxBytes: record.size, expiresInSeconds: ATTACHMENT_UPLOAD_SECONDS });
    await deps.attachments.put(record);
    return made;
  });
  return {
    attachment: toDto(record, actor, loaded, deps.attachmentConfig),
    upload: { method: 'PUT', url: target.url, fields: target.fields, headers: { 'content-type': record.contentType }, expiresAt: new Date(nowMs + ATTACHMENT_UPLOAD_SECONDS * 1000).toISOString() },
  };
}
