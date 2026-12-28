// The AI draft of the committee summary (T23; D-49).
//   GET  /api/submissions/{id}/committee-summary            the pending draft and the confirmed summary
//   POST /api/submissions/{id}/committee-summary/decision   a BA or an admin accepts, edits or rejects the draft
// Asking for a draft is the generic job route (`ai.requestJob`, task `committeeSummary`). A draft is only a suggestion: it is not
// stored on the request and the submitter never sees it. Confirming stores the text on the request with the person who confirmed it;
// only then does the submitter's view show it.
import { CONFIRMED_BEFORE_CHANGE, MAX_SUMMARY_LENGTH, type CommitteeSummaryResponse, type ConfirmedSummaryView, type DecideSummaryRequest, type SummaryDraftView } from '@intake/shared/api/ai';
import type { ReviewActionState } from '@intake/shared/api/review';
import type { Definition } from '@intake/shared/definitions/types';
import { confirmationHash, confirmedBeforeChange } from '@intake/shared/engine/workflow/index';
import { isCommitteeInsightsPayload, type CommitteeInsightsPayload } from '@intake/shared/ports/insights';
import { ConflictError } from '@intake/shared/ports/errors';
import { intakeRoleInText } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { isCommitteeSummaryPayload } from '../../ai/tasks/committeeSummary.ts';
import { hasSource } from '../../ai/sourceText.ts';
import type { AiDeps } from '../ai/deps.ts';
import { alreadyDecided, assertPending, decisionEvent, decisionOf, newestPending, recordOnSuggestion, staleVersion } from '../ai/staffDecision.ts';
import { staffSections } from '../ai/staffTask.ts';
import { summaryInputs } from './confirmInputs.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';

const allowed: ReviewActionState = { allowed: true, reasons: [] };
const blocked = (...reasons: string[]): ReviewActionState => ({ allowed: false, reasons });

/** The structure of a version 2 payload, at the top level of a view; nothing for version 1. */
const structureOf = (payload: unknown): Pick<CommitteeInsightsPayload, 'version' | 'points' | 'differences' | 'nothingYet'> | Record<string, never> =>
  isCommitteeInsightsPayload(payload) ? { version: 2, points: [...payload.points], differences: [...payload.differences], nothingYet: [...(payload.nothingYet ?? [])] } : {};

const stageNames = (def: Pick<Definition, 'workflow'>, ids: readonly string[]): string => ids.map((id) => `"${def.workflow.stages.find((s) => s.id === id)?.label ?? id}"`).join(' or ');

export async function getCommitteeSummary(deps: AiDeps, actor: AuthContext, id: string): Promise<CommitteeSummaryResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  authorize('aiStaffTask', actor, { def, submission: ws });
  const config = def.aiTasks.find((c) => c.kind === 'committeeSummary');

  const askReasons: string[] = [];
  if (!config) askReasons.push('A committee summary is not set up for this request type.');
  else {
    if (!config.stages.includes(ws.stage)) askReasons.push(`The summary is drafted while the request is in ${stageNames(def, config.stages)}.`);
    if (!hasSource(staffSections(def, ws, config))) askReasons.push('There is nothing to work from yet.');
  }
  const pending = newestPending(await deps.aiSuggestions.list(ws.id), 'committeeSummary');
  const payload = pending !== undefined && isCommitteeSummaryPayload(pending.payload) ? pending.payload : undefined;
  const draft: SummaryDraftView | undefined = pending !== undefined && payload !== undefined ? { suggestionId: pending.id, jobId: pending.jobId, text: payload.text, quotes: [...payload.quotes], ...structureOf(payload), status: 'pending' } : undefined;

  const cs = ws.committeeSummary;
  const outdated = cs !== undefined && cs.confirmedBy !== undefined && confirmedBeforeChange(def, ws, cs.answersHash, await summaryInputs(deps, def, ws));
  // The structure of the confirmed summary comes from the draft that was confirmed, and only when the text was not edited.
  const confirmedDraft = cs !== undefined && cs.confirmedBy !== undefined && cs.edited !== true && cs.suggestionId !== undefined ? (await deps.aiSuggestions.list(ws.id)).find((s) => s.id === cs.suggestionId && s.task === 'committeeSummary') : undefined;
  const confirmed: ConfirmedSummaryView | undefined =
    cs !== undefined && cs.confirmedBy !== undefined
      ? {
          text: cs.text,
          confirmedBy: cs.confirmedBy,
          confirmedAt: cs.confirmedAt ?? ws.updatedAt,
          edited: cs.edited === true,
          editor: intakeRoleInText(def),
          ...structureOf(confirmedDraft?.payload),
          outdated,
          ...(outdated ? { outdatedLabel: CONFIRMED_BEFORE_CHANGE } : {}),
        }
      : undefined;
  const confirmReasons = draft === undefined ? ['There is no draft to confirm. Ask for one first.'] : askReasons.filter((r) => r.startsWith('The summary is drafted'));
  return {
    submissionId: ws.id,
    version: ws.version,
    request: askReasons.length === 0 ? allowed : blocked(...askReasons),
    confirm: confirmReasons.length === 0 ? allowed : blocked(...confirmReasons),
    ...(draft ? { draft } : {}),
    ...(confirmed ? { confirmed } : {}),
  };
}

export async function decideCommitteeSummary(deps: AiDeps, actor: AuthContext, id: string, input: DecideSummaryRequest): Promise<CommitteeSummaryResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  authorize('decideSuggestion', actor, { def, submission: ws, suggestion: 'committeeSummary' });
  const config = def.aiTasks.find((c) => c.kind === 'committeeSummary');
  if (!config) throw new DomainError('REQUIREMENT_UNMET', 'This kind of AI help is not available yet.', { blockedBy: ['This kind of AI help is not available yet.'] });
  if (!config.stages.includes(ws.stage)) throw new DomainError('WRONG_STAGE', 'AI help is not available at this stage of the request.', { blockedBy: [`The summary is confirmed while the request is in ${stageNames(def, config.stages)}.`] });
  if (ws.version !== input.expectedVersion) throw staleVersion(ws.version);

  const suggestion = (await deps.aiSuggestions.list(ws.id)).find((s) => s.id === input.suggestionId && s.task === 'committeeSummary');
  if (!suggestion || !isCommitteeSummaryPayload(suggestion.payload)) throw notFound('That draft summary was not found.');
  const draftText = suggestion.payload.text;
  assertPending(suggestion);
  const job = await deps.aiJobs.getJob(ws.id, suggestion.jobId);

  if (input.decision === 'reject') {
    const event = decisionEvent(deps, ws, actor, suggestion, job, 'rejected');
    await recordOnSuggestion(deps, ws.id, suggestion.id, decisionOf(actor, event.at, 'rejected'));
    await deps.submissionWriter.appendEvent(ws.id, event);
    return getCommitteeSummary(deps, actor, id);
  }

  let text = draftText;
  if (input.decision === 'edit') {
    const edited = (input.editedText ?? '').trim();
    if (edited === '' || edited.length > MAX_SUMMARY_LENGTH) throw invalid('The summary needs 1 to 4000 characters.', { editedText: [`Write the summary in 1 to ${MAX_SUMMARY_LENGTH} characters.`] });
    text = edited;
  }
  const outcome = input.decision === 'edit' ? 'edited' : 'accepted';
  const event = decisionEvent(deps, ws, actor, suggestion, job, outcome);
  const next = { ...ws, committeeSummary: { text, confirmedBy: actor.name, confirmedByOid: actor.oid, confirmedAt: event.at, edited: outcome === 'edited', suggestionId: suggestion.id, answersHash: confirmationHash(def, ws, await summaryInputs(deps, def, ws)) }, updatedAt: event.at };
  const decided = { ...suggestion, decision: decisionOf(actor, event.at, outcome, outcome === 'edited' ? text : undefined) };
  try {
    // The summary, the history line and the decision on the suggestion are ONE transaction: a second confirm, or a newer draft, fails it.
    await deps.submissionWriter.commit(toAggregate(next), ws.version, [event], [], [decided]);
  } catch (error) {
    if (error instanceof ConflictError) throw error.currentVersion !== undefined ? staleVersion(error.currentVersion) : alreadyDecided();
    throw error;
  }
  return getCommitteeSummary(deps, actor, id);
}
