// Who may do what with the files of a request. Every decision comes from `can()`; nothing here restates a rule.
import type { DoorRequirement, RequiredDocumentRequirement } from '@intake/shared/definitions/doors';
import { can, type PolicyContext } from '@intake/shared/policy/index';
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import { policyRequirementFor, buildScope } from '../doors/scope.ts';
import type { DoorDeps } from '../doors/deps.ts';
import { authorize, refusal, type LoadedSubmission } from '../submissions/access.ts';
import type { AttachmentDeps } from './deps.ts';

/** The caller may read the files of this request (the owner, staff, a reviewer of a routed domain); anyone else is 403. */
export function authorizeReadFiles(actor: AuthContext, loaded: LoadedSubmission): void {
  authorize('downloadAttachment', actor, { submission: loaded.ws });
}

export function requirementsOfKind(def: LoadedSubmission['def'], kindId: string): RequiredDocumentRequirement[] {
  return (def.doorRequirements ?? []).filter((r): r is RequiredDocumentRequirement => r.kind === 'requiredDocument' && r.status === 'active' && r.documentKindId === kindId);
}

/**
 * May this person add a file now, with this document kind (or none)? A plain file follows `attachFile`. A tagged file
 * follows `uploadTaggedDocument` for the requirements that name the kind: anyone the base rule allows for their own door,
 * or the requirement's responsible role while it is open (D09). A kind no requirement names is treated as a plain file.
 * When several refuse, a 409 (right person, wrong time) is said in preference to a 403.
 */
export async function authorizeUpload(deps: AttachmentDeps, actor: AuthContext, loaded: LoadedSubmission, kindId: string | undefined): Promise<void> {
  const base: PolicyContext = { def: loaded.def, submission: loaded.ws };
  const reqs: DoorRequirement[] = kindId === undefined ? [] : requirementsOfKind(loaded.def, kindId);
  if (reqs.length === 0) return authorize('attachFile', actor, base);
  const scope = await buildScope(deps as DoorDeps, loaded, await deps.doors.load(loaded.ws.id));
  const refusals = [];
  for (const r of reqs) {
    const d = can('uploadTaggedDocument', actor, { ...base, requirement: policyRequirementFor(scope, r) });
    if (d.allowed) return;
    refusals.push(d);
  }
  const first = refusals.find((d) => !d.allowed && d.code !== 'FORBIDDEN' && d.code !== 'UNAUTHENTICATED') ?? refusals[0];
  if (first && !first.allowed) throw refusal(first);
}

export async function loadRecord(deps: AttachmentDeps, submissionId: string, attachmentId: string): Promise<AttachmentRecord> {
  const record = await deps.attachments.get(submissionId, attachmentId);
  if (!record || record.status === 'removed') throw notFound('That file was not found.');
  return record;
}

export const forbiddenStep = (message: string): DomainError => new DomainError('FORBIDDEN', message);

/** The domains with an opened review: the ones a reviewer's role is named after. */
export const routedDomains = (loaded: LoadedSubmission): string[] => loaded.ws.domainReviews.map((r) => r.domain);

/** The record as the policy sees it. */
export const policyAttachment = (r: AttachmentRecord): { uploadedByOid: string; uploadedAt: string } => ({ uploadedByOid: r.uploadedBy, uploadedAt: r.uploadedAt });
