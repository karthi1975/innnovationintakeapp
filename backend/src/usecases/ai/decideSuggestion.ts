// POST /api/submissions/{id}/ai-suggestions/{sid}/decision: accept, edit or reject one suggestion.
// Accept and edit write the answer through `saveAnswers` (same checks, same version rule) and mark its
// source as AI. Reject writes nothing to the request.
import type { DecideSuggestionRequest, DecideSuggestionResponse } from '@intake/shared/api/ai';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { isAnswered, sameValue, validateAnswer } from '@intake/shared/engine/answers/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiDecision, AiSuggestion } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { isImplemented, isStaffTask } from '../../ai/registry.ts';
import { authorize, authorizeRead, loadSubmission } from '../submissions/access.ts';
import { saveAnswers } from '../submissions/saveAnswers.ts';
import type { AiDeps } from './deps.ts';
import { isPrefillPayload, mayAudienceSee, toSuggestionResponse } from './shared.ts';

const alreadyDecided = (): DomainError =>
  new DomainError('CONFLICT', 'This suggestion was already dealt with. Reload to see the latest.', { entity: 'aiJob' });

export async function decideSuggestion(deps: AiDeps, actor: AuthContext, id: string, sid: string, input: DecideSuggestionRequest): Promise<DecideSuggestionResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;
  const audience = authorizeRead(actor, loaded);

  const suggestion = (await deps.aiSuggestions.list(ws.id)).find((s) => s.id === sid);
  // A door draft is decided from its door route, which knows the requirement.
  if (!suggestion || suggestion.task === 'doorDraft' || suggestion.task === 'routingAdds' || !mayAudienceSee(audience, suggestion.task)) throw notFound('That suggestion was not found.');
  const job = await deps.aiJobs.getJob(ws.id, suggestion.jobId);

  authorize('decideSuggestion', actor, { def, submission: ws, suggestion: suggestion.task, ...(job?.domain !== undefined ? { domain: job.domain } : {}) });
  // A score, a summary and a follow-up proposal are decided from their own routes (T23): the answer is the same for each, after the policy has said who may.
  if (isStaffTask(suggestion.task) || !isImplemented(suggestion.task) || !isPrefillPayload(suggestion.payload)) {
    throw new DomainError('REQUIREMENT_UNMET', 'This kind of AI help is not available yet.', { blockedBy: ['This kind of AI help is not available yet.'] });
  }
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

  if (input.decision === 'reject') {
    const decided = await record({ by: actor.oid, at: now, accepted: false, outcome: 'rejected' });
    return { version: ws.version, suggestion: toSuggestionResponse(decided)! };
  }

  // accept / edit: the person's own value for an edit, the proposal for an accept.
  const { questionId } = suggestion.payload;
  const question = def.questions.find((q) => q.id === questionId);
  const config = def.aiTasks.find((c) => c.kind === suggestion.task);
  if (!question || !config?.targetViewId) throw new DomainError('REQUIREMENT_UNMET', 'This suggestion no longer matches the form.', { blockedBy: ['This suggestion no longer matches the form.'] });
  if (input.expectedVersion === undefined) throw invalid('Send the version you are looking at.', { expectedVersion: ['Reload the page and try again.'] });
  let value: AnswerValue;
  if (input.decision === 'edit') {
    if (input.editedValue === undefined) throw invalid('Enter the answer you want to save.', { [questionId]: ['Enter the answer you want to save.'] });
    const check = validateAnswer(question, input.editedValue);
    if (!check.ok) throw invalid('That answer needs fixing before it can be saved.', { [questionId]: [check.message] });
    value = input.editedValue;
  } else {
    value = suggestion.payload.value;
  }

  // The version the person saw, before anything else, so a stale click is a clean 409.
  if (ws.version !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'Someone else changed this request while you were editing. Reload and try again.', {
      currentVersion: ws.version,
      currentAnswers: { [questionId]: ws.answers[questionId] ?? null },
      entity: 'submission',
    });
  }
  // AI-2: typed text is never replaced without the person's say-so.
  const existing = ws.answers[questionId];
  if (isAnswered(existing) && !sameValue(existing, value) && input.replaceExisting !== true) {
    throw new DomainError('WOULD_OVERWRITE', 'You already answered this question. Confirm to replace your answer.', { blockedBy: ['You already answered this question.'] });
  }

  const outcome = input.decision === 'edit' ? 'edited' : 'accepted';
  const saved = await saveAnswers(deps, actor, id, {
    viewId: config.targetViewId,
    answers: { [questionId]: value },
    expectedVersion: input.expectedVersion,
    ai: { suggestionId: suggestion.id, jobId: suggestion.jobId, task: suggestion.task, decision: outcome },
  });
  const decided = await record({ by: actor.oid, at: now, accepted: true, outcome, ...(outcome === 'edited' ? { editedValue: value } : {}) });
  return { version: saved.version, suggestion: toSuggestionResponse(decided)! };
}
