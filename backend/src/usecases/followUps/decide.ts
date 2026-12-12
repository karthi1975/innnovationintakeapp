// POST /api/submissions/{id}/follow-ups/proposals/{sid}/decision: the analyst approves, edits or rejects one AI proposal (D-44).
// This is the ONLY way a follow-up question comes to exist: there is no route that creates one from scratch. An approved
// follow-up is stored on the request as `approved`, which the submitter cannot see; sending it ("Ask for more information") makes it theirs.
import type { DecideFollowUpRequest, FollowUpsResponse } from '@intake/shared/api/followUps';
import type { StoredFollowUp } from '@intake/shared/engine/workflow/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { sameWords } from '../../ai/sourceText.ts';
import { checkFollowUpFields, isFollowUpPayload } from '../../ai/tasks/followUps.ts';
import type { AiDeps } from '../ai/deps.ts';
import { alreadyDecided, assertPending, decisionEvent, decisionOf, recordOnSuggestion, staleVersion } from '../ai/staffDecision.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';
import { followUpsView } from './view.ts';

export async function decideFollowUp(deps: AiDeps, actor: AuthContext, id: string, suggestionId: string, input: DecideFollowUpRequest): Promise<FollowUpsResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  authorize('decideSuggestion', actor, { def, submission: ws, suggestion: 'followUps' });
  const config = def.aiTasks.find((c) => c.kind === 'followUps');
  if (!config) throw new DomainError('REQUIREMENT_UNMET', 'This kind of AI help is not available yet.', { blockedBy: ['This kind of AI help is not available yet.'] });
  if (!config.stages.includes(ws.stage)) throw new DomainError('WRONG_STAGE', 'AI help is not available at this stage of the request.', { blockedBy: ['Follow-up questions are decided in triage or assessment.'] });
  if (ws.version !== input.expectedVersion) throw staleVersion(ws.version);

  const suggestion = (await deps.aiSuggestions.list(ws.id)).find((s) => s.id === suggestionId && s.task === 'followUps');
  if (!suggestion || !isFollowUpPayload(suggestion.payload)) throw notFound('That proposed question was not found.');
  const payload = suggestion.payload;
  assertPending(suggestion);
  const job = await deps.aiJobs.getJob(ws.id, suggestion.jobId);

  if (input.decision === 'reject') {
    const event = decisionEvent(deps, ws, actor, suggestion, job, 'rejected');
    await recordOnSuggestion(deps, ws.id, suggestion.id, decisionOf(actor, event.at, 'rejected'));
    await deps.submissionWriter.appendEvent(ws.id, event);
    return followUpsView(deps, def, ws);
  }

  // The wording the analyst approves: the proposal as it is, or their own change of it (checked exactly like the AI's was).
  let fields: { label: string; help?: string; type: StoredFollowUp['type']; options?: { id: string; label: string }[] } = {
    label: payload.label,
    ...(payload.help !== undefined ? { help: payload.help } : {}),
    type: payload.type,
    ...(payload.options !== undefined ? { options: payload.options } : {}),
  };
  if (input.decision === 'edit') {
    if (input.edited === undefined) throw invalid('Say how you want to change the question.', { edited: ['Give the question you want to ask.'] });
    const checked = checkFollowUpFields(input.edited);
    if (!checked.ok) throw invalid('That question cannot be used.', checked.fieldErrors);
    fields = checked.fields;
  }
  if (ws.followUps.some((f) => f.status !== 'withdrawn' && sameWords(f.label, fields.label))) {
    throw invalid('That question was already asked.', { label: ['This request already has that follow-up question.'] });
  }

  const outcome = input.decision === 'edit' ? 'edited' : 'accepted';
  const event = decisionEvent(deps, ws, actor, suggestion, job, outcome);
  const edited = outcome === 'edited' && (fields.label !== payload.label || fields.type !== payload.type || (fields.help ?? '') !== (payload.help ?? '') || JSON.stringify(fields.options ?? []) !== JSON.stringify(payload.options ?? []));
  const followUp: StoredFollowUp = {
    id: `fu.${deps.ids.ulid()}`,
    label: fields.label,
    ...(fields.help !== undefined ? { help: fields.help } : {}),
    type: fields.type,
    ...(fields.options !== undefined ? { options: fields.options } : {}),
    status: 'approved',
    ...(payload.rationale !== '' ? { rationale: payload.rationale } : {}),
    origin: { suggestionId: suggestion.id, jobId: suggestion.jobId, model: job?.model ?? '', promptVersion: job?.promptVersion ?? '', editedByBa: edited },
    approvedBy: { oid: actor.oid, name: actor.name },
    approvedAt: event.at,
  };
  const next = { ...ws, followUps: [...ws.followUps, followUp], updatedAt: event.at };
  const decided = { ...suggestion, decision: decisionOf(actor, event.at, outcome, outcome === 'edited' ? fields : undefined) };
  try {
    // The follow-up, the history line and the decision on the proposal are ONE transaction: a second approval of the same proposal fails it.
    await deps.submissionWriter.commit(toAggregate(next), ws.version, [{ ...event, detail: { ...event.detail, followUpId: followUp.id } }], [], [decided]);
  } catch (error) {
    if (error instanceof ConflictError) throw error.currentVersion !== undefined ? staleVersion(error.currentVersion) : alreadyDecided();
    throw error;
  }
  const after = await loadSubmission(deps, id);
  return followUpsView(deps, after.def, after.ws);
}
