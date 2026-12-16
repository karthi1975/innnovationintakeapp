// POST /api/submissions/{id}/doors/requirements/{rid}/ai-suggestions/{sid}/decision: accept, edit or reject one door draft.
// Accept and edit save the answer through `saveDoorAnswers` (same checks, per-question revisions, history) marked as
// AI-sourced. Reject writes nothing to the answers. AI-2: typed text is never replaced without `replaceExisting`.
import type { DecideDoorSuggestionRequest, DecideDoorSuggestionResponse } from '@intake/shared/api/ai';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { isAnswered, sameValue, validateAnswer } from '@intake/shared/engine/answers/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiDecision, AiSuggestion } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import type { DoorDraftPayload } from '../../ai/tasks/doorDraft.ts';
import { requirementQuestionIds } from '../doors/committed.ts';
import { saveDoorAnswers } from '../doors/answers.ts';
import { guardRequirement } from '../doors/gate.ts';
import { loadDoorScope } from '../doors/scope.ts';
import { ownerAnswerView, ownerValueOf } from '../doors/shared.ts';
import { audienceFor } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import { isBriefItem, isDoorDraftPayload, toSuggestionResponse } from './shared.ts';

const alreadyDecided = (): DomainError => new DomainError('CONFLICT', 'This suggestion was already dealt with. Reload to see the latest.', { entity: 'aiJob' });

export async function decideDoorSuggestion(deps: AiDeps, actor: AuthContext, id: string, rid: string, sid: string, input: DecideDoorSuggestionRequest): Promise<DecideDoorSuggestionResponse> {
  const scope = await loadDoorScope(deps, id);
  const { ws, def, state } = scope;
  // Who: the same answer as asking for a draft, so a stranger learns nothing.
  const r = guardRequirement(scope, actor, rid, 'aiDoorDraft');

  const suggestion = (await deps.aiSuggestions.list(ws.id)).find((s) => s.id === sid);
  // A brief point or a comparison (doorDraft version 2) is never an answer: staff may Dismiss it, and nothing else is done with it.
  if (suggestion && isBriefItem(suggestion) && (suggestion.payload as { requirementId?: unknown }).requirementId === r.id) {
    if (audienceFor(actor, ws) === 'submitter') throw notFound('That suggestion was not found.');
    if (input.decision !== 'reject') throw invalid('This is a note, not an answer. It can only be dismissed.', { decision: ['A brief point or a comparison cannot be accepted or edited. Dismiss it, or ignore it.'] });
    if (suggestion.decision !== undefined || suggestion.supersededByJobId !== undefined) throw alreadyDecided();
    try {
      const decided = await deps.aiSuggestions.decide(ws.id, suggestion.id, { by: actor.oid, at: deps.clock.now(), accepted: false, outcome: 'rejected' });
      return { answerRevs: state.answers.answerRevs, answersVersion: state.answers.version, suggestion: toSuggestionResponse(decided)! };
    } catch (error) {
      if (error instanceof ConflictError) throw alreadyDecided();
      throw error;
    }
  }
  if (!suggestion || suggestion.task !== 'doorDraft' || !isDoorDraftPayload(suggestion.payload) || suggestion.payload.requirementId !== r.id) throw notFound('That suggestion was not found.');
  const payload: DoorDraftPayload = suggestion.payload;
  const job = await deps.aiJobs.getJob(ws.id, suggestion.jobId);
  // Staff share a request's drafts; the owner decides only the drafts they asked for.
  if (audienceFor(actor, ws) === 'submitter' && job?.requestedBy !== actor.oid) throw notFound('That suggestion was not found.');
  if (suggestion.decision !== undefined || suggestion.supersededByJobId !== undefined) throw alreadyDecided();

  const now = deps.clock.now();
  const record = async (decision: AiDecision): Promise<AiSuggestion> => {
    try {
      return await deps.aiSuggestions.decide(ws.id, suggestion.id, decision);
    } catch (error) {
      if (error instanceof ConflictError) throw alreadyDecided();
      throw error;
    }
  };
  const owner = audienceFor(actor, ws) === 'submitter';
  const respond = (decided: AiSuggestion, answerRevs: Record<string, number>, answersVersion: number): DecideDoorSuggestionResponse => ({ answerRevs, answersVersion, suggestion: toSuggestionResponse(decided)! });

  if (input.decision === 'reject') {
    const decided = await record({ by: actor.oid, at: now, accepted: false, outcome: 'rejected' });
    // The same revisions and version a save and GET /doors give this caller.
    if (!owner) return respond(decided, state.answers.answerRevs, state.answers.version);
    const mine = ownerAnswerView(scope);
    return respond(decided, mine.answerRevs, mine.answersVersion);
  }

  const { questionId } = payload;
  const question = def.questions.find((q) => q.id === questionId);
  if (!question || !requirementQuestionIds(def, r).includes(questionId)) {
    throw new DomainError('REQUIREMENT_UNMET', 'This suggestion no longer matches the form.', { blockedBy: ['This suggestion no longer matches the form.'] });
  }
  let value: AnswerValue;
  if (input.decision === 'edit') {
    if (input.editedValue === undefined) throw invalid('Enter the answer you want to save.', { [questionId]: ['Enter the answer you want to save.'] });
    const check = validateAnswer(question, input.editedValue);
    if (!check.ok) throw invalid('That answer needs fixing before it can be saved.', { [questionId]: [check.message] });
    value = input.editedValue;
  } else {
    value = payload.value;
  }

  // AI-2: typed text is never replaced without the person's say-so.
  // What the person can see: the owner does not see staff typing that is not committed, nor is refused because of it.
  const existing = owner ? ownerValueOf(state.answers, questionId) : state.answers.answers[questionId];
  if (isAnswered(existing) && !sameValue(existing, value) && input.replaceExisting !== true) {
    throw new DomainError('WOULD_OVERWRITE', 'You already answered this question. Confirm to replace your answer.', { blockedBy: ['You already answered this question.'] });
  }

  const outcome = input.decision === 'edit' ? 'edited' : 'accepted';
  const saved = await saveDoorAnswers(deps, actor, id, {
    requirementId: r.id,
    answers: { [questionId]: value },
    baseRevs: { [questionId]: input.baseRev ?? (state.answers.answerRevs[questionId] ?? 0) },
    ai: { suggestionId: suggestion.id, jobId: suggestion.jobId, task: 'doorDraft', decision: outcome },
  });
  const decided = await record({ by: actor.oid, at: now, accepted: true, outcome, ...(outcome === 'edited' ? { editedValue: value } : {}) });
  return respond(decided, saved.answerRevs, saved.answersVersion);
}
