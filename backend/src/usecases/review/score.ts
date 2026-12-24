// The AI draft score of one domain's review (T23; D-5, D-49, AI-3).
//   GET  /api/submissions/{id}/domains/{domain}/score            the rubric, the pending draft and the confirmed score
//   POST /api/submissions/{id}/domains/{domain}/score/decision   a reviewer of THAT domain accepts, edits or rejects the draft
// Asking for a draft is the generic job route (`ai.requestJob`, task `domainScore`). A draft is only a suggestion: nothing is
// stored on the review, and nothing reaches the submitter, until a reviewer of the domain confirms it. A BA or an admin may ask for
// a draft and read it, never confirm it. The rules for who and which stage are the policy's; the confirmed score is stored on the
// review (its own version, so two domains never conflict) as `assessment`.
import { CONFIRMED_BEFORE_CHANGE, SAMPLE_RUBRIC_BANNER, type ConfirmedScoreView, type DecideScoreRequest, type DomainScoreResponse, type ScoreCriterionView, type ScoreDraftView, type ScoreRubricView } from '@intake/shared/api/ai';
import type { ReviewActionState } from '@intake/shared/api/review';
import type { Definition, DomainId, Rubric } from '@intake/shared/definitions/types';
import { can } from '@intake/shared/policy/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiSuggestion } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { domainScoreConfigFor, isDomainScorePayload, rubricFor, type DomainScorePayload } from '../../ai/tasks/domainScore.ts';
import { notReadSentence } from '../../ai/documents.ts';
import { confirmationHash, confirmedBeforeChange, type ScoreCriterion } from '@intake/shared/engine/workflow/index';
import { hasSource } from '../../ai/sourceText.ts';
import type { AiDeps } from '../ai/deps.ts';
import { alreadyDecided, assertPending, decisionEvent, decisionOf, newestPending, recordOnSuggestion, staleVersion } from '../ai/staffDecision.ts';
import { assertRubricMayScore, staffSections } from '../ai/staffTask.ts';
import { authorize } from '../submissions/access.ts';
import { scoreInputs } from './confirmInputs.ts';
import { loadReviewForRead, loadReviewForWrite } from './gate.ts';
import { domainLabelOf } from './view.ts';

/** The longest rationale a reviewer may confirm (characters). */
const MAX_RATIONALE = 2000;

const allowed: ReviewActionState = { allowed: true, reasons: [] };
const blocked = (...reasons: string[]): ReviewActionState => ({ allowed: false, reasons });

const rubricView = (r: Rubric): ScoreRubricView => ({
  id: r.id,
  status: r.status,
  ...(r.status === 'sample' ? { sampleLabel: SAMPLE_RUBRIC_BANNER } : {}),
  scale: { min: r.scale.min, max: r.scale.max, anchors: { ...r.scale.anchors } },
  criteria: r.criteria.map((c) => ({ id: c.id, label: c.label, guidance: c.guidance, weight: c.weight })),
});

const criteriaView = (criteria: readonly ScoreCriterion[]): ScoreCriterionView[] =>
  criteria.map((c) => ({ id: c.id, label: c.label, score: c.score, note: c.note, quote: c.quote, ...(c.source !== undefined ? { source: c.source } : {}) }));

const stageNames = (def: Pick<Definition, 'workflow'>, ids: readonly string[]): string => ids.map((id) => `"${def.workflow.stages.find((s) => s.id === id)?.label ?? id}"`).join(' or ');

export async function getDomainScore(deps: AiDeps, actor: AuthContext, id: string, domain: DomainId): Promise<DomainScoreResponse> {
  const scope = await loadReviewForRead(deps, actor, id, domain);
  const { ws, def, review } = scope;
  const config = domainScoreConfigFor(def, domain);
  const rubric = config ? rubricFor(def, config, domain) : undefined;

  // Can a draft be asked for now?
  const askReasons: string[] = [];
  if (!config || !rubric) askReasons.push('Scoring is not set up for this domain.');
  else {
    if (!config.stages.includes(ws.stage)) askReasons.push(`A score is drafted while the request is in ${stageNames(def, config.stages)}.`);
    if (review.closedAt !== undefined) askReasons.push('This review is closed.');
    if (rubric.status === 'sample' && !deps.capabilities.scoringAvailable) askReasons.push('Scoring is switched off here until an approved rubric is published.');
    if (!hasSource(staffSections(def, ws, config))) askReasons.push('There is nothing to work from yet.');
  }

  const pending = newestPending(await deps.aiSuggestions.list(ws.id), 'domainScore', domain);
  const payload = pending !== undefined && isDomainScorePayload(pending.payload) ? pending.payload : undefined;
  const draft: ScoreDraftView | undefined =
    pending !== undefined && payload !== undefined
      ? { suggestionId: pending.id, jobId: pending.jobId, score: payload.score, rationale: payload.rationale, criteria: criteriaView(payload.criteria), unratedCriterionIds: [...payload.unratedCriterionIds], documents: (payload.documents ?? []).map((d) => ({ ref: d.ref, name: d.name, read: d.read, ...(d.note !== undefined ? { note: d.note } : {}) })), notReadNotes: (payload.documents ?? []).filter((d) => !d.read).map(notReadSentence), status: 'pending' }
      : undefined;

  // Can the draft be confirmed now? Only a reviewer of this domain (AI-3).
  const mayConfirm = can('decideSuggestion', actor, { def, submission: ws, suggestion: 'domainScore', domain }).allowed;
  const confirmReasons: string[] = [];
  if (!mayConfirm) confirmReasons.push('Only a reviewer of this domain confirms a score.');
  else if (draft === undefined) confirmReasons.push('There is no draft to confirm. Ask for one first.');
  else if (askReasons.length > 0) confirmReasons.push(...askReasons);

  const a = review.assessment;
  const confirmedRubric = a !== undefined ? def.rubrics.find((r) => r.id === a.rubricId) : undefined;
  const outdated = a !== undefined && a.confirmedBy !== undefined && confirmedBeforeChange(def, ws, a.answersHash, await scoreInputs(deps, def, ws, domain));
  const confirmed: ConfirmedScoreView | undefined =
    a !== undefined && a.confirmedBy !== undefined
      ? {
          score: a.score,
          rationale: a.rationale,
          rubricId: a.rubricId,
          ...(confirmedRubric?.status === 'sample' ? { sampleLabel: SAMPLE_RUBRIC_BANNER } : {}),
          confirmedBy: a.confirmedBy,
          confirmedAt: a.confirmedAt ?? review.signedOffAt ?? ws.updatedAt,
          edited: a.edited === true,
          ...(a.criteria !== undefined ? { criteria: criteriaView(a.criteria) } : {}),
          outdated,
          ...(outdated ? { outdatedLabel: CONFIRMED_BEFORE_CHANGE } : {}),
        }
      : undefined;

  return {
    submissionId: ws.id,
    domain,
    domainLabel: domainLabelOf(def, domain),
    version: review.version ?? 0,
    ...(rubric ? { rubric: rubricView(rubric) } : {}),
    request: askReasons.length === 0 ? allowed : blocked(...askReasons),
    confirm: confirmReasons.length === 0 ? allowed : blocked(...confirmReasons),
    ...(draft ? { draft } : {}),
    ...(confirmed ? { confirmed } : {}),
  };
}

/** A score is a number on the rubric's scale with at most one decimal. */
function checkScore(rubric: Rubric, score: unknown): number {
  const tenths = typeof score === 'number' ? Math.round(score * 10) : NaN;
  if (typeof score !== 'number' || !Number.isFinite(score) || Math.abs(score * 10 - tenths) > 1e-9) {
    throw invalid('Enter a score with at most one decimal.', { editedScore: ['Enter a number such as 3 or 3.5.'] });
  }
  if (score < rubric.scale.min || score > rubric.scale.max) {
    throw invalid('That score is outside the rubric scale.', { editedScore: [`Enter a score from ${rubric.scale.min} to ${rubric.scale.max}.`] });
  }
  return score;
}

export async function decideDomainScore(deps: AiDeps, actor: AuthContext, id: string, domain: DomainId, input: DecideScoreRequest): Promise<DomainScoreResponse> {
  const scope = await loadReviewForWrite(deps, actor, id, domain);
  const { ws, def, review } = scope;
  // AI-3: only a reviewer of THIS domain confirms. A BA or an admin asks for a draft and reads it; they never decide it.
  authorize('decideSuggestion', actor, { def, submission: ws, suggestion: 'domainScore', domain });

  const config = domainScoreConfigFor(def, domain);
  const rubric = config ? rubricFor(def, config, domain) : undefined;
  if (!config || !rubric) throw new DomainError('NOT_CONFIGURED', 'Scoring is not set up for this domain.', { blockedBy: ['Scoring is not set up for this domain.'] });
  if (!config.stages.includes(ws.stage)) throw new DomainError('WRONG_STAGE', 'A score can only be confirmed while the review is open.', { blockedBy: [`A score is confirmed while the request is in ${stageNames(def, config.stages)}.`] });
  if (review.closedAt !== undefined) throw new DomainError('WRONG_STAGE', 'This review is closed.', { blockedBy: ['This review is closed.'] });
  assertRubricMayScore(deps, rubric);
  if ((review.version ?? 0) !== input.expectedVersion) throw staleVersion(review.version ?? 0);

  const suggestion = (await deps.aiSuggestions.list(ws.id)).find((s) => s.id === input.suggestionId && s.task === 'domainScore');
  if (!suggestion || !isDomainScorePayload(suggestion.payload) || suggestion.payload.domain !== domain) throw notFound('That draft score was not found.');
  const payload: DomainScorePayload = suggestion.payload;
  assertPending(suggestion);
  const job = await deps.aiJobs.getJob(ws.id, suggestion.jobId);

  if (input.decision === 'reject') {
    const event = decisionEvent(deps, ws, actor, suggestion, job, 'rejected', { domain });
    await recordOnSuggestion(deps, ws.id, suggestion.id, decisionOf(actor, event.at, 'rejected'));
    await deps.submissionWriter.appendEvent(ws.id, event);
    return getDomainScore(deps, actor, id, domain);
  }

  // accept / edit: the reviewer's own score and words for an edit, the draft as it is for an accept.
  let score = payload.score;
  let rationale = payload.rationale;
  if (input.decision === 'edit') {
    if (input.editedScore === undefined && input.editedRationale === undefined) throw invalid('Change the score or the rationale, or accept the draft as it is.', { editedScore: ['Enter your score.'] });
    if (input.editedScore !== undefined) score = checkScore(rubric, input.editedScore);
    if (input.editedRationale !== undefined) {
      rationale = input.editedRationale.trim();
      if (rationale === '' || rationale.length > MAX_RATIONALE) throw invalid('The rationale needs 1 to 2000 characters.', { editedRationale: [`Write the reason in 1 to ${MAX_RATIONALE} characters.`] });
    }
  }
  const outcome = input.decision === 'edit' ? 'edited' : 'accepted';
  const event = decisionEvent(deps, ws, actor, suggestion, job, outcome, { domain, detail: { score, rubricId: payload.rubricId } });
  const next = {
    ...review,
    assessment: {
      score,
      rationale,
      rubricId: payload.rubricId,
      confirmedBy: actor.name,
      confirmedByOid: actor.oid,
      confirmedAt: event.at,
      edited: outcome === 'edited',
      suggestionId: suggestion.id,
      criteria: payload.criteria,
      answersHash: confirmationHash(def, ws, await scoreInputs(deps, def, ws, domain)),
    },
  };
  // The review and the decision on the draft are one write, conditional on the draft still being pending: a reviewer who rejected it a
  // moment earlier makes this fail instead of leaving a score that is both rejected and confirmed.
  const decided: AiSuggestion = { ...suggestion, decision: decisionOf(actor, event.at, outcome, outcome === 'edited' ? { score, rationale } : undefined) };
  try {
    await deps.submissionWriter.putDomainReview(scope.agg, { review: next, expectedVersion: review.version ?? 0 }, [event], [decided]);
  } catch (error) {
    if (error instanceof ConflictError) {
      const now = (await deps.aiSuggestions.list(ws.id)).find((s) => s.id === suggestion.id);
      if (now === undefined || now.decision !== undefined || now.supersededByJobId !== undefined) throw alreadyDecided();
      throw staleVersion(error.currentVersion ?? (review.version ?? 0));
    }
    throw error;
  }
  return getDomainScore(deps, actor, id, domain);
}
