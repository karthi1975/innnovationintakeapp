// The single list of API routes, read by the local server, the route sweep and (later) CDK.
// Pure data: it imports types only, so infra can read it without pulling in backend code.
// Each backend task appends its entries here. CDK refuses an entry whose `entry` is not a
// `*.lambda.ts` file.
import type { Role } from '@intake/shared/definitions/types';
import type { PolicyAction } from '@intake/shared/policy/matrix';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ManifestEntry {
  /** Stable short id, used in logs. */
  id: string;
  method: HttpMethod;
  /** With `{name}` placeholders, e.g. `/api/submissions/{id}`. */
  path: string;
  /** The Lambda entry file under `backend/src`. The route itself is the sibling without `.lambda`. */
  entry: `functions/${string}.lambda.ts`;
  /** Read-only table access for GET, read/write for the rest. */
  access: 'read' | 'write';
  /** The role gate: any signed-in person, or one of these roles. */
  auth: 'any' | readonly Role[];
  /** The row of the authorization matrix this route belongs to. The sweep fails without one. */
  action: PolicyAction;
  /**
   * `pipeline`: the shared `can(action, actor)` runs in the pipeline, for actions that need no loaded
   * record. `usecase`: the use-case calls `can` with the loaded aggregate.
   */
  authorize: 'pipeline' | 'usecase';
}

export const ROUTE_MANIFEST: readonly ManifestEntry[] = [
  { id: 'me.get', method: 'GET', path: '/api/me', entry: 'functions/me/get.lambda.ts', access: 'read', auth: 'any', action: 'me', authorize: 'pipeline' },
  { id: 'types.list', method: 'GET', path: '/api/types', entry: 'functions/types/list.lambda.ts', access: 'read', auth: 'any', action: 'me', authorize: 'pipeline' },
  // D-28: any signed-in person reads a published version; what they get depends on their role (staff all, others the submitter part).
  { id: 'types.getDefinition', method: 'GET', path: '/api/types/{typeId}/definitions/{version}', entry: 'functions/types/getDefinition.lambda.ts', access: 'read', auth: 'any', action: 'me', authorize: 'pipeline' },
  // T11: submitter API. `by-reference` is listed before `{id}` so the fixed segment wins.
  { id: 'submissions.create', method: 'POST', path: '/api/submissions', entry: 'functions/submissions/create.lambda.ts', access: 'write', auth: 'any', action: 'createDraft', authorize: 'pipeline' },
  { id: 'submissions.listMine', method: 'GET', path: '/api/submissions', entry: 'functions/submissions/listMine.lambda.ts', access: 'read', auth: 'any', action: 'listMine', authorize: 'pipeline' },
  { id: 'submissions.byReference', method: 'GET', path: '/api/submissions/by-reference/{ref}', entry: 'functions/submissions/byReference.lambda.ts', access: 'read', auth: 'any', action: 'readSubmission', authorize: 'usecase' },
  { id: 'submissions.get', method: 'GET', path: '/api/submissions/{id}', entry: 'functions/submissions/get.lambda.ts', access: 'read', auth: 'any', action: 'readSubmission', authorize: 'usecase' },
  { id: 'submissions.history', method: 'GET', path: '/api/submissions/{id}/history', entry: 'functions/submissions/history.lambda.ts', access: 'read', auth: 'any', action: 'readSubmission', authorize: 'usecase' },
  { id: 'submissions.seen', method: 'POST', path: '/api/submissions/{id}/seen', entry: 'functions/submissions/seen.lambda.ts', access: 'write', auth: 'any', action: 'listMine', authorize: 'usecase' },
  { id: 'submissions.saveAnswers', method: 'PATCH', path: '/api/submissions/{id}/answers', entry: 'functions/submissions/saveAnswers.lambda.ts', access: 'write', auth: 'any', action: 'saveAnswers', authorize: 'usecase' },
  { id: 'submissions.transition', method: 'POST', path: '/api/submissions/{id}/transitions', entry: 'functions/submissions/transition.lambda.ts', access: 'write', auth: 'any', action: 'transition', authorize: 'usecase' },
  // AI: prefill platform. The policy action depends on the task, so the use-case calls `can` itself.
  { id: 'ai.requestJob', method: 'POST', path: '/api/submissions/{id}/ai-jobs', entry: 'functions/ai/requestJob.lambda.ts', access: 'write', auth: 'any', action: 'aiPrefill', authorize: 'usecase' },
  { id: 'ai.getJob', method: 'GET', path: '/api/submissions/{id}/ai-jobs/{jobId}', entry: 'functions/ai/getJob.lambda.ts', access: 'read', auth: 'any', action: 'readSubmission', authorize: 'usecase' },
  { id: 'ai.listSuggestions', method: 'GET', path: '/api/submissions/{id}/ai-suggestions', entry: 'functions/ai/listSuggestions.lambda.ts', access: 'read', auth: 'any', action: 'readSubmission', authorize: 'usecase' },
  { id: 'ai.decideSuggestion', method: 'POST', path: '/api/submissions/{id}/ai-suggestions/{sid}/decision', entry: 'functions/ai/decideSuggestion.lambda.ts', access: 'write', auth: 'any', action: 'decideSuggestion', authorize: 'usecase' },
  // D-53: "Accept all". The same action and rules as the single decision, many suggestions in one transaction.
  { id: 'ai.decideSuggestionsBatch', method: 'POST', path: '/api/submissions/{id}/ai-suggestions/decisions', entry: 'functions/ai/decideSuggestionsBatch.lambda.ts', access: 'write', auth: 'any', action: 'decideSuggestion', authorize: 'usecase' },
  // Similar past requests, for staff only (ARCH-ai-assistance section 5). The use-case reads the request, then calls `can` for the list asked for.
  { id: 'similar.list', method: 'GET', path: '/api/submissions/{id}/similar', entry: 'functions/retrieval/list.lambda.ts', access: 'read', auth: 'any', action: 'similarRequests', authorize: 'usecase' },
  { id: 'similar.listForDomain', method: 'GET', path: '/api/submissions/{id}/similar/domains/{domain}', entry: 'functions/retrieval/listForDomain.lambda.ts', access: 'read', auth: 'any', action: 'similarForDomain', authorize: 'usecase' },
  { id: 'similar.notSimilar', method: 'POST', path: '/api/submissions/{id}/similar/{otherId}/not-similar', entry: 'functions/retrieval/notSimilar.lambda.ts', access: 'write', auth: 'any', action: 'dismissSimilar', authorize: 'usecase' },
  { id: 'similar.undoNotSimilar', method: 'POST', path: '/api/submissions/{id}/similar/{otherId}/not-similar/undo', entry: 'functions/retrieval/undoNotSimilar.lambda.ts', access: 'write', auth: 'any', action: 'dismissSimilar', authorize: 'usecase' },
  // T13: BA workspace. Staff only (`auth` is the first gate; the matrix row decides the rest).
  { id: 'workspace.queue', method: 'GET', path: '/api/queues/{typeId}/stages/{stage}', entry: 'functions/workspace/queue.lambda.ts', access: 'read', auth: ['ba', 'admin'], action: 'stageQueue', authorize: 'pipeline' },
  { id: 'workspace.workList', method: 'GET', path: '/api/queues/{typeId}/work', entry: 'functions/workspace/workList.lambda.ts', access: 'read', auth: ['ba', 'admin'], action: 'stageQueue', authorize: 'pipeline' },
  { id: 'workspace.assign', method: 'PUT', path: '/api/submissions/{id}/assignee', entry: 'functions/workspace/assign.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'assignRequest', authorize: 'usecase' },
  { id: 'workspace.view', method: 'GET', path: '/api/submissions/{id}/workspace', entry: 'functions/workspace/view.lambda.ts', access: 'read', auth: ['ba', 'admin'], action: 'stageQueue', authorize: 'usecase' },
  { id: 'workspace.confirmCarried', method: 'POST', path: '/api/submissions/{id}/carried/confirm', entry: 'functions/workspace/confirmCarried.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'confirmCarried', authorize: 'usecase' },
  { id: 'workspace.routingPreview', method: 'GET', path: '/api/submissions/{id}/routing', entry: 'functions/workspace/routingPreview.lambda.ts', access: 'read', auth: ['ba', 'admin'], action: 'stageQueue', authorize: 'usecase' },
  { id: 'workspace.routingConfirm', method: 'POST', path: '/api/submissions/{id}/routing/confirm', entry: 'functions/workspace/routingConfirm.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'routingOverride', authorize: 'usecase' },
  { id: 'workspace.routingDecide', method: 'PUT', path: '/api/submissions/{id}/routing/{domain}', entry: 'functions/workspace/routingDecide.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'routingOverride', authorize: 'usecase' },
  { id: 'workspace.routingAdd', method: 'POST', path: '/api/submissions/{id}/routing/add', entry: 'functions/workspace/routingAdd.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'routingAdd', authorize: 'usecase' },
  { id: 'workspace.routingClear', method: 'DELETE', path: '/api/submissions/{id}/routing/{domain}', entry: 'functions/workspace/routingClear.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'routingOverride', authorize: 'usecase' },
  { id: 'workspace.undo', method: 'POST', path: '/api/submissions/{id}/undo', entry: 'functions/workspace/undo.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'undo', authorize: 'usecase' },
  { id: 'workspace.dismissKeptCheck', method: 'POST', path: '/api/submissions/{id}/kept-checks/{questionId}/dismiss', entry: 'functions/workspace/dismissKeptCheck.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'dismissKeptCheck', authorize: 'usecase' },
  { id: 'workspace.resolveFlag', method: 'PUT', path: '/api/submissions/{id}/misroute-flags/{fid}', entry: 'functions/workspace/resolveFlag.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'resolveFlag', authorize: 'usecase' },
  // T21: domain review. `auth` is 'any' because a reviewer's role is per domain (`domain:<id>`); the use-case checks it with the matrix row.
  { id: 'review.queue', method: 'GET', path: '/api/queues/{typeId}/domains/{domain}', entry: 'functions/review/queue.lambda.ts', access: 'read', auth: 'any', action: 'domainQueue', authorize: 'usecase' },
  { id: 'review.get', method: 'GET', path: '/api/submissions/{id}/domains/{domain}', entry: 'functions/review/get.lambda.ts', access: 'read', auth: 'any', action: 'domainQueue', authorize: 'usecase' },
  { id: 'review.assign', method: 'PUT', path: '/api/submissions/{id}/domains/{domain}/assignee', entry: 'functions/review/assign.lambda.ts', access: 'write', auth: 'any', action: 'assignOwnDomainReview', authorize: 'usecase' },
  { id: 'review.signOff', method: 'POST', path: '/api/submissions/{id}/domains/{domain}/sign-off', entry: 'functions/review/signOff.lambda.ts', access: 'write', auth: 'any', action: 'signOff', authorize: 'usecase' },
  { id: 'review.withdraw', method: 'DELETE', path: '/api/submissions/{id}/domains/{domain}/sign-off', entry: 'functions/review/withdraw.lambda.ts', access: 'write', auth: 'any', action: 'signOff', authorize: 'usecase' },
  { id: 'review.flag', method: 'POST', path: '/api/submissions/{id}/domains/{domain}/misroute-flags', entry: 'functions/review/flag.lambda.ts', access: 'write', auth: 'any', action: 'flagMisrouted', authorize: 'usecase' },
  // T15: the definition editor API. Admin only; the matrix row `editDefinition` is checked in the pipeline and again in each use-case.
  { id: 'admin.types.list', method: 'GET', path: '/api/admin/types', entry: 'functions/admin/listTypes.lambda.ts', access: 'read', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.types.create', method: 'POST', path: '/api/admin/types', entry: 'functions/admin/createType.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.types.update', method: 'PUT', path: '/api/admin/types/{typeId}', entry: 'functions/admin/updateType.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.get', method: 'GET', path: '/api/admin/types/{typeId}/draft', entry: 'functions/admin/getDraft.lambda.ts', access: 'read', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.open', method: 'POST', path: '/api/admin/types/{typeId}/draft', entry: 'functions/admin/openDraft.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.edit', method: 'POST', path: '/api/admin/types/{typeId}/draft/edits', entry: 'functions/admin/edit.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.lint', method: 'POST', path: '/api/admin/types/{typeId}/draft/lint', entry: 'functions/admin/lint.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.diff', method: 'GET', path: '/api/admin/types/{typeId}/draft/diff', entry: 'functions/admin/diff.lambda.ts', access: 'read', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.explain', method: 'POST', path: '/api/admin/types/{typeId}/draft/explain', entry: 'functions/admin/explain.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.routingTrial', method: 'GET', path: '/api/admin/types/{typeId}/draft/routing-trial', entry: 'functions/admin/routingTrial.lambda.ts', access: 'read', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.publish', method: 'POST', path: '/api/admin/types/{typeId}/draft/publish', entry: 'functions/admin/publish.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.discard', method: 'POST', path: '/api/admin/types/{typeId}/draft/discard', entry: 'functions/admin/discard.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.draft.importLibrary', method: 'POST', path: '/api/admin/types/{typeId}/draft/import-library', entry: 'functions/admin/importLibrary.lambda.ts', access: 'write', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.versions.list', method: 'GET', path: '/api/admin/types/{typeId}/versions', entry: 'functions/admin/listVersions.lambda.ts', access: 'read', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  { id: 'admin.versions.get', method: 'GET', path: '/api/admin/types/{typeId}/versions/{version}', entry: 'functions/admin/getVersion.lambda.ts', access: 'read', auth: ['admin'], action: 'editDefinition', authorize: 'pipeline' },
  // D-28 exception path: the admin moves one request to another published version, with a reason. The reason is part of the policy check, so the use-case runs it.
  { id: 'admin.submissions.upgrade', method: 'POST', path: '/api/admin/submissions/{id}/definition-upgrade', entry: 'functions/admin/upgradeSubmission.lambda.ts', access: 'write', auth: ['admin'], action: 'moveDefinitionVersion', authorize: 'usecase' },
  // D07: door work on a request (ARCH-door-requirements section 4 and 7). `auth` is 'any' except waive, which only a BA or an admin may do;
  // who may act on a given requirement is decided in the use-case (responsible role and workable, shared policy).
  { id: 'doors.get', method: 'GET', path: '/api/submissions/{id}/doors', entry: 'functions/doors/get.lambda.ts', access: 'read', auth: 'any', action: 'readDoors', authorize: 'usecase' },
  { id: 'doors.saveAnswers', method: 'PATCH', path: '/api/submissions/{id}/doors/answers', entry: 'functions/doors/saveAnswers.lambda.ts', access: 'write', auth: 'any', action: 'saveDoorAnswers', authorize: 'usecase' },
  { id: 'doors.externalForm', method: 'PUT', path: '/api/submissions/{id}/doors/requirements/{rid}/external-form', entry: 'functions/doors/externalForm.lambda.ts', access: 'write', auth: 'any', action: 'updateExternalForm', authorize: 'usecase' },
  { id: 'doors.waive', method: 'POST', path: '/api/submissions/{id}/doors/requirements/{rid}/waive', entry: 'functions/doors/waive.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'waiveRequirement', authorize: 'usecase' },
  { id: 'doors.unwaive', method: 'DELETE', path: '/api/submissions/{id}/doors/requirements/{rid}/waive', entry: 'functions/doors/unwaive.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'waiveRequirement', authorize: 'usecase' },
  { id: 'doors.recordedElsewhere', method: 'POST', path: '/api/submissions/{id}/doors/requirements/{rid}/recorded-elsewhere', entry: 'functions/doors/recordedElsewhere.lambda.ts', access: 'write', auth: 'any', action: 'recordElsewhere', authorize: 'usecase' },
  { id: 'doors.issue', method: 'POST', path: '/api/submissions/{id}/doors/requirements/{rid}/issue', entry: 'functions/doors/issue.lambda.ts', access: 'write', auth: 'any', action: 'issueDocument', authorize: 'usecase' },
  { id: 'doors.snapshots', method: 'GET', path: '/api/submissions/{id}/doors/requirements/{rid}/snapshots', entry: 'functions/doors/snapshots.lambda.ts', access: 'read', auth: 'any', action: 'readDoorSnapshots', authorize: 'usecase' },
  { id: 'doors.snapshot', method: 'GET', path: '/api/submissions/{id}/doors/requirements/{rid}/snapshots/{n}', entry: 'functions/doors/snapshot.lambda.ts', access: 'read', auth: 'any', action: 'readDoorSnapshots', authorize: 'usecase' },
  // D12: AI draft of a door's answers. Asking and deciding are checked in the use-case with the responsible-and-workable rule.
  { id: 'doors.aiDraft', method: 'POST', path: '/api/submissions/{id}/doors/requirements/{rid}/ai-draft', entry: 'functions/ai/doorDraft.lambda.ts', access: 'write', auth: 'any', action: 'aiDoorDraft', authorize: 'usecase' },
  { id: 'doors.aiDecide', method: 'POST', path: '/api/submissions/{id}/doors/requirements/{rid}/ai-suggestions/{sid}/decision', entry: 'functions/ai/decideDoorSuggestion.lambda.ts', access: 'write', auth: 'any', action: 'aiDoorDraft', authorize: 'usecase' },
  // T25 / D09: file attachments on a request. `auth` is 'any' (a reviewer's role is per domain); the use-case checks the matrix row with the loaded
  // request. `complete` and `retag` use the rule of the action they continue (attach, re-tag); a tagged upload is judged with `uploadTaggedDocument` inside `start`.
  { id: 'attachments.list', method: 'GET', path: '/api/submissions/{id}/attachments', entry: 'functions/attachments/list.lambda.ts', access: 'read', auth: 'any', action: 'downloadAttachment', authorize: 'usecase' },
  { id: 'attachments.start', method: 'POST', path: '/api/submissions/{id}/attachments', entry: 'functions/attachments/start.lambda.ts', access: 'write', auth: 'any', action: 'attachFile', authorize: 'usecase' },
  { id: 'attachments.complete', method: 'POST', path: '/api/submissions/{id}/attachments/{aid}/complete', entry: 'functions/attachments/complete.lambda.ts', access: 'write', auth: 'any', action: 'attachFile', authorize: 'usecase' },
  { id: 'attachments.download', method: 'GET', path: '/api/submissions/{id}/attachments/{aid}/download', entry: 'functions/attachments/download.lambda.ts', access: 'read', auth: 'any', action: 'downloadAttachment', authorize: 'usecase' },
  { id: 'attachments.remove', method: 'DELETE', path: '/api/submissions/{id}/attachments/{aid}', entry: 'functions/attachments/remove.lambda.ts', access: 'write', auth: 'any', action: 'removeAttachment', authorize: 'usecase' },
  { id: 'attachments.retag', method: 'PUT', path: '/api/submissions/{id}/attachments/{aid}/kind', entry: 'functions/attachments/retag.lambda.ts', access: 'write', auth: 'any', action: 'retagAttachment', authorize: 'usecase' },
  // T23: AI score, committee summary and follow-up questions. Asking for a draft is `ai.requestJob`; reading and deciding are here.
  // A score is read by staff or a reviewer of the domain and confirmed by a reviewer of THAT domain only (the use-case checks the domain).
  // The summary and the follow-ups are staff work; nobody creates a follow-up except by deciding an AI proposal (D-44).
  { id: 'scores.get', method: 'GET', path: '/api/submissions/{id}/domains/{domain}/score', entry: 'functions/review/scoreGet.lambda.ts', access: 'read', auth: 'any', action: 'domainQueue', authorize: 'usecase' },
  { id: 'scores.decide', method: 'POST', path: '/api/submissions/{id}/domains/{domain}/score/decision', entry: 'functions/review/scoreDecide.lambda.ts', access: 'write', auth: 'any', action: 'decideSuggestion', authorize: 'usecase' },
  { id: 'summary.get', method: 'GET', path: '/api/submissions/{id}/committee-summary', entry: 'functions/review/summaryGet.lambda.ts', access: 'read', auth: ['ba', 'admin'], action: 'aiStaffTask', authorize: 'usecase' },
  { id: 'summary.decide', method: 'POST', path: '/api/submissions/{id}/committee-summary/decision', entry: 'functions/review/summaryDecide.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'decideSuggestion', authorize: 'usecase' },
  { id: 'followUps.list', method: 'GET', path: '/api/submissions/{id}/follow-ups', entry: 'functions/followUps/list.lambda.ts', access: 'read', auth: ['ba', 'admin'], action: 'aiStaffTask', authorize: 'usecase' },
  { id: 'followUps.decide', method: 'POST', path: '/api/submissions/{id}/follow-ups/proposals/{sid}/decision', entry: 'functions/followUps/decide.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'decideSuggestion', authorize: 'usecase' },
  { id: 'followUps.edit', method: 'PATCH', path: '/api/submissions/{id}/follow-ups/{fid}', entry: 'functions/followUps/edit.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'editFollowUp', authorize: 'usecase' },
  { id: 'followUps.withdraw', method: 'POST', path: '/api/submissions/{id}/follow-ups/{fid}/withdraw', entry: 'functions/followUps/withdraw.lambda.ts', access: 'write', auth: ['ba', 'admin'], action: 'withdrawFollowUp', authorize: 'usecase' },
  // T27 (export audit): the browser makes the file; this records who exported which request, scope and format, before the file exists (D-40, D-47).
  { id: 'audit.exports', method: 'POST', path: '/api/audit/exports', entry: 'functions/audit/exports.lambda.ts', access: 'write', auth: 'any', action: 'exportRequest', authorize: 'usecase' },
  // AS-4: approved sponsors (ARCH-approved-sponsors 3.3). Reading the active list is for any signed-in person; every `/api/admin/` row is admin only.
  // The pipeline runs `can` (no record to load) and each use-case checks again, so neither gate can be skipped.
  { id: 'sponsors.list', method: 'GET', path: '/api/sponsors', entry: 'functions/sponsors/list.lambda.ts', access: 'read', auth: 'any', action: 'readSponsors', authorize: 'pipeline' },
  { id: 'admin.sponsors.list', method: 'GET', path: '/api/admin/sponsors', entry: 'functions/admin/sponsorsList.lambda.ts', access: 'read', auth: ['admin'], action: 'manageSponsors', authorize: 'pipeline' },
  { id: 'admin.sponsors.create', method: 'POST', path: '/api/admin/sponsors', entry: 'functions/admin/sponsorsCreate.lambda.ts', access: 'write', auth: ['admin'], action: 'manageSponsors', authorize: 'pipeline' },
  { id: 'admin.sponsors.update', method: 'PUT', path: '/api/admin/sponsors/{sponsorId}', entry: 'functions/admin/sponsorsUpdate.lambda.ts', access: 'write', auth: ['admin'], action: 'manageSponsors', authorize: 'pipeline' },
  { id: 'admin.sponsors.history', method: 'GET', path: '/api/admin/sponsors/{sponsorId}/history', entry: 'functions/admin/sponsorsHistory.lambda.ts', access: 'read', auth: ['admin'], action: 'manageSponsors', authorize: 'pipeline' },
  { id: 'admin.settings.intakeContact', method: 'PUT', path: '/api/admin/settings/intake-contact', entry: 'functions/admin/sponsorsIntakeContact.lambda.ts', access: 'write', auth: ['admin'], action: 'manageSponsors', authorize: 'pipeline' },
];

export function findManifestEntry(id: string, manifest: readonly ManifestEntry[] = ROUTE_MANIFEST): ManifestEntry {
  const entry = manifest.find((e) => e.id === id);
  if (!entry) throw new Error(`route "${id}" is not in the manifest`);
  return entry;
}
