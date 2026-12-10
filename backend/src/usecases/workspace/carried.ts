// POST /api/submissions/{id}/carried/confirm: the BA confirms values proposed from round 1 (D-13, D-32). What was
// carried from where is stored with the answer, the answer is published to the submitter at once (confirming is
// marking it answered, D-41), and nothing is stored until this call.
import type { ConfirmCarriedRequest, ConfirmCarriedResponse } from '@intake/shared/api/workspace';
import type { FieldErrors } from '@intake/shared/api/common';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { carriedDescription, carriedValues, effectiveAnswers, validateAnswers } from '@intake/shared/engine/answers/index';
import type { AnswerMetaEntry, VisibleAnswer } from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';
import type { WorkspaceDeps } from './deps.ts';
import { carriedItems } from './preview.ts';

export async function confirmCarried(deps: WorkspaceDeps, actor: AuthContext, id: string, input: ConfirmCarriedRequest): Promise<ConfirmCarriedResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  authorize('confirmCarried', actor, { submission: ws });
  const view = def.views.find((v) => v.id === input.viewId);
  if (!view) throw invalid('That form does not exist.', { viewId: ['That form does not exist in this request type. Reload the page.'] });
  // Confirming writes an answer, so the stage and role rules for saving that form apply.
  authorize('saveAnswers', actor, { def, submission: ws, viewId: input.viewId });
  if (ws.version !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { currentVersion: ws.version, entity: 'submission' });
  }

  const wanted = [...new Set(input.questionIds)];
  const carried = new Map(carriedValues(def, ws.answers, ws.answerMeta ?? {}).map((c) => [c.targetId, c]));
  const fieldErrors: FieldErrors = {};
  for (const q of wanted) {
    const c = carried.get(q);
    if (!view.questionIds.includes(q)) fieldErrors[q] = ['This question is not on this form.'];
    else if (!c || c.status === 'confirmed') fieldErrors[q] = ['There is nothing to confirm for this question.'];
  }
  if (Object.keys(fieldErrors).length > 0) throw invalid('Some of these cannot be confirmed.', fieldErrors);

  const now = deps.clock.now();
  const effective = effectiveAnswers(def, ws.answers);
  const answers: Record<QuestionId, AnswerValue> = { ...ws.answers };
  const visible: Record<QuestionId, VisibleAnswer> = { ...ws.visibleAnswers };
  const meta: Record<QuestionId, AnswerMetaEntry> = { ...ws.answerMeta };
  const from: Record<QuestionId, { sourceId: QuestionId; value: AnswerValue | null }> = {};
  for (const q of wanted) {
    const c = carried.get(q)!;
    const sourceValue = effective[c.sourceId];
    const value = c.status === 'suggested' ? (c.suggested as AnswerValue) : answers[q];
    if (value === undefined) continue;
    if (c.status === 'suggested') {
      answers[q] = value;
      visible[q] = { value, publishedAt: now, by: actor.name };
    }
    const { pendingPublish: _p, carriedDescribeFrom: _d, ...rest } = meta[q] ?? {};
    void _p;
    void _d;
    // D-54: the follow-up text this carry took is stored too, so a later change to it is told as "sourceChanged".
    const cf = def.questions.find((x) => x.id === q)?.carryForward;
    const description = cf ? carriedDescription(cf, effective) : '';
    meta[q] = {
      ...rest,
      source: 'carriedConfirmed',
      ...(sourceValue !== undefined ? { carriedFrom: sourceValue } : {}),
      ...(description !== '' ? { carriedDescribeFrom: description } : {}),
      carriedFromQuestionId: c.sourceId,
      confirmedBy: actor.name,
      confirmedAt: now,
    };
    from[q] = { sourceId: c.sourceId, value: sourceValue ?? null };
  }
  const problems = validateAnswers(def, answers, ws.followUps);
  const bad = wanted.filter((q) => problems[q] !== undefined);
  if (bad.length > 0) throw invalid('Some of these values are not valid answers.', Object.fromEntries(bad.map((q) => [q, [problems[q] as string]])));

  const next = { ...ws, answers, visibleAnswers: visible, answerMeta: meta, updatedAt: now };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'carriedConfirmed',
    visibility: 'staff',
    detail: { viewId: input.viewId, questionIds: wanted, carriedFrom: from },
  };
  const committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, [event]);
  return { version: committed.version, updatedAt: now, confirmedQuestionIds: wanted, carried: carriedItems(def, next) };
}
