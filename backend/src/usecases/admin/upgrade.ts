// Move one request to another published definition version (D-28 exception path, ARCH "Definition lifecycle").
// Admin only (`can('moveDefinitionVersion')`, reason required), version-checked, nothing written on a refusal.
import type { DefinitionUpgradeRequest, DefinitionUpgradeResponse } from '@intake/shared/api/admin';
import type { FieldErrors } from '@intake/shared/api/common';
import type { AnswerValue, Definition, QuestionId } from '@intake/shared/definitions/types';
import { validateAnswers } from '@intake/shared/engine/answers/index';
import type { AnswerMetaEntry, VisibleAnswer, WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import type { SubmissionDeps } from '../submissions/deps.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';

const isFollowUpId = (id: string): boolean => id.startsWith('fu.');
const label = (def: Definition, id: QuestionId): string => def.questions.find((q) => q.id === id)?.label ?? id;

export async function moveToDefinitionVersion(deps: SubmissionDeps, actor: AuthContext, id: string, input: DefinitionUpgradeRequest): Promise<DefinitionUpgradeResponse> {
  // 1. Who, and the reason: before anything about the request is revealed.
  authorize('moveDefinitionVersion', actor, { reason: input.reason });
  const { ws } = await loadSubmission(deps, id);
  const reason = input.reason.trim();
  if (ws.version !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { currentVersion: ws.version, entity: 'submission' });
  }
  const from = ws.definitionVersion;
  const to = input.toVersion;
  // 2. The target: a published version of this request's own type.
  const published = await deps.definitions.listVersions(ws.typeId);
  const target = published.includes(to) ? await deps.definitions.getPublished(ws.typeId, to) : null;
  if (!target) throw notFound('That version of the request type was not found.');
  if (to === from) {
    const why = `This request is already on version ${from}.`;
    throw new DomainError('REQUIREMENT_UNMET', why, { blockedBy: [why] });
  }
  // 3. The current stage must exist there.
  if (!target.workflow.stages.some((s) => s.id === ws.stage)) {
    const why = `Version ${to} has no stage "${ws.stage}", which is where this request is now.`;
    throw new DomainError('REQUIREMENT_UNMET', why, { blockedBy: [why] });
  }
  // And so must the stage a step here goes back to (the reply to "request more information" returns the request to where it was asked).
  const goesBack = target.workflow.transitions.some((t) => typeof t.to !== 'string' && t.from.includes(ws.stage));
  if (goesBack && ws.previousStage !== undefined && !target.workflow.stages.some((s) => s.id === ws.previousStage)) {
    const why = `Version ${to} has no stage "${ws.previousStage}", which this request goes back to from where it is now.`;
    throw new DomainError('REQUIREMENT_UNMET', why, { blockedBy: [why] });
  }
  // 4. Answers by question id; follow-up answers stay; the rest of the old version's answers are retired.
  const kept: Record<QuestionId, AnswerValue> = {};
  const retired: Record<QuestionId, AnswerValue> = {};
  const targetIds = new Set(target.questions.map((q) => q.id));
  for (const [q, v] of Object.entries(ws.answers)) (isFollowUpId(q) || targetIds.has(q) ? kept : retired)[q] = v;
  const problems = validateAnswers(target, kept, ws.followUps);
  const entries = Object.entries(problems);
  if (entries.length > 0) {
    const fieldErrors: FieldErrors = Object.fromEntries(entries.map(([q, m]) => [q, [m]]));
    throw new DomainError('UNPROCESSABLE', `The answers on this request would not be valid in version ${to}.`, {
      fieldErrors,
      blockedBy: entries.map(([q, m]) => `"${label(target, q)}": ${m}`),
    });
  }
  const retiredIds = Object.keys(retired);

  // 5. Apply in one conditional write with one history event.
  const now = deps.clock.now();
  const visibleAnswers: Record<QuestionId, VisibleAnswer> = Object.fromEntries(Object.entries(ws.visibleAnswers).filter(([q]) => !(q in retired)));
  const meta = Object.fromEntries(Object.entries(ws.answerMeta ?? {}).filter(([q]) => !(q in retired))) as Record<QuestionId, AnswerMetaEntry>;
  const { answerMeta: _old, ...base } = ws;
  void _old;
  const previouslyRetired = (ws.extra['retiredAnswers'] ?? {}) as Record<QuestionId, AnswerValue>;
  const next: WorkflowSubmission = {
    ...base,
    definitionVersion: to,
    answers: kept,
    visibleAnswers,
    ...(Object.keys(meta).length > 0 ? { answerMeta: meta } : {}),
    extra: retiredIds.length > 0 ? { ...ws.extra, retiredAnswers: { ...previouslyRetired, ...retired } } : ws.extra,
    updatedAt: now,
  };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'definitionUpgraded',
    reason,
    visibility: 'staff',
    detail: { fromVersion: from, toVersion: to, retiredQuestionIds: retiredIds },
  };
  try {
    const committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, [event]);
    return { version: committed.version, fromVersion: from, toVersion: to, updatedAt: now, retiredQuestionIds: retiredIds };
  } catch (error) {
    if (error instanceof ConflictError) throw new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { ...(error.currentVersion !== undefined ? { currentVersion: error.currentVersion } : {}), entity: 'submission' });
    throw error;
  }
}
