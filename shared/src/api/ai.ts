// AI API (ARCH "AI job design", "API surface"): request a job, poll it, list the suggestions it produced,
// decide one. Pure types and one pure message table: the server and the browser both import them.
//
// Routes:
//   POST /api/submissions/{id}/ai-jobs                          RequestAiJobRequest  -> 202 RequestAiJobResponse
//   GET  /api/submissions/{id}/ai-jobs/{jobId}                  -> 200 AiJobResponse
//   GET  /api/submissions/{id}/ai-suggestions                   -> 200 AiSuggestionsResponse
//   POST /api/submissions/{id}/ai-suggestions/{sid}/decision    DecideSuggestionRequest -> 200 DecideSuggestionResponse
//   POST /api/submissions/{id}/ai-suggestions/decisions         DecideSuggestionsBatchRequest -> 200 DecideSuggestionsBatchResponse
// T23 adds three staff tasks to the job route (`task: 'domainScore' | 'committeeSummary' | 'followUps'`); each is read and decided
// on its own route (see "domain score", "committee summary" below and `followUps.ts`), never through the suggestion routes above.
//
// Errors (see ErrorCode): 400 VALIDATION, 403 FORBIDDEN, 404 NOT_FOUND, 409 WRONG_STAGE (not with you any
// more), 409 JOB_ALREADY_RUNNING, 409 CONFLICT (stale `expectedVersion`, carries currentVersion; or the
// suggestion was already decided), 409 WOULD_OVERWRITE (accept or edit over an answer you typed, send
// `replaceExisting: true` after asking), 409 REQUIREMENT_UNMET (that kind of AI help is not available yet).
import type { AnswerValue, AiTaskKind, DomainId, QuestionId } from '../definitions/types.ts';
import type { InsightDifference, InsightNothingYet, InsightPoint } from '../ports/insights.ts';
import type { IsoTimestamp } from '../ports/models.ts';
import type { ReviewActionState } from './review.ts';

export type AiJobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

/** Why a job failed. The same codes as the `LlmClient` port. */
export type AiJobErrorCode = 'not_configured' | 'timeout' | 'rate_limited' | 'unavailable' | 'invalid_output';

/** Plain-language cause per code, safe to show as is. Every message ends by saying the form still works. */
export const AI_ERROR_MESSAGES: Readonly<Record<AiJobErrorCode, string>> = {
  not_configured: 'AI help is not set up on this system, so it could not read your idea. You can answer the questions yourself.',
  timeout: 'The AI service took too long to answer. Try again, or answer the questions yourself.',
  rate_limited: 'The AI service is busy right now. Wait a minute and try again, or answer the questions yourself.',
  unavailable: 'The AI service could not be reached. Try again later, or answer the questions yourself.',
  invalid_output: 'The AI service sent back something we could not use. Try again, or answer the questions yourself.',
};

export const aiErrorMessage = (code: AiJobErrorCode): string => AI_ERROR_MESSAGES[code];

// ── request a job ──

/** Longest narrative a job accepts (characters). */
export const MAX_NARRATIVE_LENGTH = 20000;

export interface RequestAiJobRequest {
  task: AiTaskKind;
  /** `domainScore` only (required then): the domain to draft a score for. */
  domain?: DomainId | undefined;
  /**
   * prefill: the idea in the person's own words. When omitted, the saved answer to the narrative question
   * is used. The text is kept on the job only until it ends and is never written to the answers.
   */
  narrative?: string | undefined;
}

export interface RequestAiJobResponse {
  jobId: string;
  status: 'queued';
}

// ── poll a job ──

export interface AiJobResponse {
  id: string;
  task: AiTaskKind;
  status: AiJobStatus;
  createdAt: IsoTimestamp;
  finishedAt?: IsoTimestamp;
  /** Present when `status` is `failed`. */
  errorCode?: AiJobErrorCode;
  /** Plain-language reason, present when `status` is `failed`. */
  cause?: string;
  /** Present when `status` is `succeeded`: how many suggestions were kept and how many were dropped. */
  suggestionCount?: number;
  dropped?: number;
}

// ── suggestions ──

export type AiSuggestionStatus = 'pending' | 'accepted' | 'edited' | 'rejected';

export interface AiSuggestionResponse {
  id: string;
  jobId: string;
  task: AiTaskKind;
  /** The question this proposes an answer for (prefill; a door question for doorDraft). */
  questionId: QuestionId;
  /** doorDraft only: the door requirement whose question this is. */
  requirementId?: string;
  /** Already in the shape of an answer to that question. */
  proposedValue: AnswerValue;
  /** A short passage copied from the person's own text that supports the value. */
  quote: string;
  /** Present (true) when the model did not find this in the person's words and the question asks for "Unsure: not stated" instead; the quote is then empty. */
  notStated?: boolean;
  /**
   * Present when the person's words may mean an answer that would remove an IT domain: AI never suggests that, so the suggestion
   * is Unsure and this carries the answer it may mean (`value`, in the shape of an answer; `valueLabel` when known) with the quote.
   * The person may choose it as their own answer.
   */
  mayMean?: { value: AnswerValue; valueLabel?: string; quote: string };
  status: AiSuggestionStatus;
  decidedAt?: IsoTimestamp;
  /** For `edited`: the value the person saved instead. */
  editedValue?: AnswerValue;
  /**
   * doorDraft version 2 only, staff only. Absent = a drafted answer. `brief`: a point about this request (`text`, with `quote` from
   * this request's own words). `comparison`: a note about a past request (`requestId`, `point`, `quoteHere?` from this request,
   * `quoteThere` from that request). Neither is an answer: `questionId` and `proposedValue` are empty, it can never be accepted or
   * edited, and the only decision on it is `reject` (Dismiss).
   */
  kind?: 'brief' | 'comparison';
  text?: string;
  point?: string;
  requestId?: string;
  quoteHere?: string;
  quoteThere?: string;
  /** `brief` and `comparison`: the label of the question each quote was found under (set by the code). */
  quoteLabel?: string;
  quoteHereLabel?: string;
  quoteThereLabel?: string;
  /**
   * doorDraft version 2, staff only, sent only where the quote is sent: the id of the question whose answer the quote was found in
   * (`quoteQuestionId` for a drafted answer or a brief point, `quoteHereQuestionId` for a comparison's `quoteHere`). Absent on a draft
   * made before it existed.
   */
  quoteQuestionId?: string;
  quoteHereQuestionId?: string;
}

/**
 * One AI check (C2, IR-A16): the requester answered an option that removes an IT domain, and the AI found words in their own text
 * that support an option that would ADD one. It is a prompt to look, never an answer. `descriptionHash` names the description it
 * read (`descriptionHash` in the shared checks engine): the page and the server ignore it once the description has changed.
 */
export interface AiCheckResponse {
  questionId: QuestionId;
  answer: string;
  suggested: string;
  quote: string;
  sourceQuestionId: QuestionId;
  descriptionHash: string;
  raisedBy: 'ai';
}

/** Present for the requester when the request type asks for AI checks (a prefill task with `output: 'checks'`); absent otherwise. */
export interface AiChecksResponse {
  enabled: true;
  items: AiCheckResponse[];
}

/** Pending suggestions of the latest run, plus the ones already decided. Replaced suggestions are not listed. */
export interface AiSuggestionsResponse {
  items: AiSuggestionResponse[];
  checks?: AiChecksResponse;
}

// ── decide ──

export interface DecideSuggestionRequest {
  decision: 'accept' | 'edit' | 'reject';
  /** Required for `edit`. */
  editedValue?: AnswerValue | undefined;
  /** Required for `accept` and `edit` (they write an answer); ignored for `reject`. */
  expectedVersion?: number | undefined;
  /** Confirms that a typed answer to the same question may be replaced (AI-2). */
  replaceExisting?: boolean | undefined;
}

export interface DecideSuggestionResponse {
  /** Send this back as `expectedVersion` on the next save. Unchanged by `reject`. */
  version: number;
  suggestion: AiSuggestionResponse;
}

// ── door drafts (task doorDraft, ARCH-door-requirements D12) ──
//
// Routes (the job and the suggestions are read with the generic routes above; only asking and deciding are door routes):
//   POST /api/submissions/{id}/doors/requirements/{rid}/ai-draft                       -> 202 RequestAiJobResponse
//   POST /api/submissions/{id}/doors/requirements/{rid}/ai-suggestions/{sid}/decision  DecideDoorSuggestionRequest -> 200 DecideDoorSuggestionResponse
// Extra errors: 409 NOT_CONFIGURED (no doorDraft set up for this door), 409 WRONG_STAGE, 409 WOULD_OVERWRITE (send
// `replaceExisting: true` after asking), 409 CONFLICT (stale `baseRev`, or the suggestion was already decided).

export interface DecideDoorSuggestionRequest {
  decision: 'accept' | 'edit' | 'reject';
  /** Required for `edit`. */
  editedValue?: AnswerValue | undefined;
  /** The revision of that question the person saw (absent = the current one). A later save of the same question is 409 CONFLICT. */
  baseRev?: number | undefined;
  /** Confirms that a typed answer to the same question may be replaced (AI-2). */
  replaceExisting?: boolean | undefined;
}

export interface DecideDoorSuggestionResponse {
  /** Send back as the revision of the question on the next save. */
  answerRevs: Record<QuestionId, number>;
  answersVersion: number;
  suggestion: AiSuggestionResponse;
}

// ── decide many at once ("Accept all", D-53) ──

/** The most decisions one batch carries. */
export const MAX_BATCH_DECISIONS = 50;

export interface DecideSuggestionsBatchItem {
  suggestionId: string;
  decision: 'accept' | 'reject';
}

/**
 * POST /api/submissions/{id}/ai-suggestions/decisions. 1 to 50 decisions on the owner's own prefill suggestions,
 * applied in ONE transaction: one version bump and one history event, or nothing. The same authorization and stage
 * rules as the single decision route; a stale `expectedVersion` is 409 CONFLICT with `error.currentVersion`.
 */
export interface DecideSuggestionsBatchRequest {
  expectedVersion: number;
  decisions: DecideSuggestionsBatchItem[];
}

/**
 * Why a decision was left undone. The suggestion stays as it was, so the person can still decide it one by one.
 * - `alreadyDecided`: already accepted, edited or rejected, replaced by a newer run, or listed twice in this batch.
 * - `wouldOverwrite`: the person typed a different answer to that question (never replaced by a batch).
 * - `notVisible`: the question is hidden once the other accepted answers are applied.
 * - `invalid`: no such suggestion for this person, not a suggestion this build presents, or a value that no longer fits.
 */
export type SkipReason = 'alreadyDecided' | 'wouldOverwrite' | 'notVisible' | 'invalid';

export interface SkippedSuggestion {
  suggestionId: string;
  reason: SkipReason;
}

export interface DecideSuggestionsBatchResponse {
  /** Send this back as `expectedVersion` on the next save. One more than before when any decision took effect, else unchanged. */
  version: number;
  /** The decisions that took effect, in the order sent, with their new status (`accepted` or `rejected`). */
  applied: AiSuggestionResponse[];
  skipped: SkippedSuggestion[];
}

// ── domain score (task domainScore, T23; D-5, D-49, AI-3) ──
//
// A reviewer (or the analyst) asks for a DRAFT score of one domain's review against the domain's rubric. The draft is an AI
// suggestion: only a reviewer of THAT domain confirms it (accept, edit or reject), and only a confirmed score is stored and shown
// to the submitter (labelled with `rubric.sampleLabel` while the rubric is a sample).
//
// Routes:
//   POST /api/submissions/{id}/ai-jobs                               {task:'domainScore', domain}  -> 202 RequestAiJobResponse (poll the generic job route)
//   GET  /api/submissions/{id}/domains/{domain}/score                -> 200 DomainScoreResponse   (a BA, an admin, or a reviewer of that domain)
//   POST /api/submissions/{id}/domains/{domain}/score/decision       DecideScoreRequest -> 200 DomainScoreResponse   (a reviewer of that domain only)
// Errors: 403 FORBIDDEN (not your domain; the analyst and admin may ask for a draft but never confirm it), 409 RUBRIC_NOT_APPROVED
// (outside a local run a SAMPLE rubric never scores), 409 NOT_CONFIGURED (this request type scores no such domain), 409 WRONG_STAGE,
// 409 JOB_ALREADY_RUNNING, 409 CONFLICT (stale review `expectedVersion` with `error.currentVersion`, or the draft was already dealt
// with or replaced), 400 VALIDATION (an edited score outside the rubric's scale, or an empty rationale).

/** The words that label every result of a sample rubric. */
export const SAMPLE_RUBRIC_BANNER = 'SAMPLE RUBRIC \u2014 not for decisions';

export interface ScoreRubricView {
  id: string;
  status: 'sample' | 'approved';
  /** Present exactly when `status` is `sample`: show it next to every score from this rubric. */
  sampleLabel?: string;
  scale: { min: number; max: number; anchors: Record<number, string> };
  criteria: { id: string; label: string; guidance: string; weight: number }[];
}

export interface ScoreCriterionView {
  id: string;
  label: string;
  /** On the rubric's scale. */
  score: number;
  note: string;
  /** Copied word for word from the request; the server drops a rating whose quote is not found there. */
  quote: string;
  /** Where the quote is from: an answer, or a document with where in it ("HECVAT, DOCU-01"). */
  source?: { kind: 'answer'; label: string } | { kind: 'document'; ref: string; name: string; locator: string };
}

/** A file the draft looked at. The name is the kind and an ordinal ("HECVAT file 1"), never the file name. */
export interface ScoreDocumentView {
  ref: string;
  name: string;
  read: boolean;
  /** When not read: why, in plain words. When read: where reading stopped, if it did. */
  note?: string;
}

/** The AI's draft, waiting for a reviewer of the domain. */
export interface ScoreDraftView {
  suggestionId: string;
  jobId: string;
  /** The criteria scores averaged by their weights (the server computes it), on the rubric's scale. */
  score: number;
  rationale: string;
  criteria: ScoreCriterionView[];
  /** Criteria the AI gave no usable rating for (left out, so the draft says what it did not cover). */
  unratedCriterionIds: string[];
  /** Attached documents the draft looked at, and the ones it could not read with the reason. Empty when the rubric reads none. */
  documents: ScoreDocumentView[];
  /** One plain sentence per file not read, for the screen to show as it is. */
  notReadNotes: string[];
  /** Always `pending` here: a decided draft is not offered again. */
  status: 'pending';
}

/** What staff and the owner read beside a score or summary whose answers have changed since it was confirmed. */
export const CONFIRMED_BEFORE_CHANGE = 'Confirmed before the answers changed';

export interface ConfirmedScoreView {
  score: number;
  rationale: string;
  rubricId: string;
  /** Present exactly when the rubric is a sample. */
  sampleLabel?: string;
  confirmedBy: string;
  confirmedAt: IsoTimestamp;
  /** True when the reviewer changed the AI's score or wording. */
  edited: boolean;
  criteria?: ScoreCriterionView[];
  /** True when the answers changed after this was confirmed (the sign-off hash rule). The confirmation is kept; it can be confirmed again. */
  outdated?: boolean;
  /** Present exactly when `outdated`: "Confirmed before the answers changed". */
  outdatedLabel?: string;
}

export interface DomainScoreResponse {
  submissionId: string;
  domain: DomainId;
  domainLabel: string;
  /** The review's own version: send it as `expectedVersion` on the decision, as for a sign-off. */
  version: number;
  /** The rubric this domain would be scored against; absent when this request type has no scoring for the domain. */
  rubric?: ScoreRubricView;
  /** Whether a draft can be asked for now (a BA, an admin or a reviewer of the domain), and why not in words. */
  request: ReviewActionState;
  /** Whether the caller may confirm the pending draft (a reviewer of the domain only), and why not in words. */
  confirm: ReviewActionState;
  /** The newest draft that nobody has dealt with. */
  draft?: ScoreDraftView;
  /** The score a reviewer confirmed; the submitter sees only this. */
  confirmed?: ConfirmedScoreView;
}

export interface DecideScoreRequest {
  suggestionId: string;
  decision: 'accept' | 'edit' | 'reject';
  /** `edit` only: the reviewer's own score, within the rubric's scale (one decimal at most). */
  editedScore?: number | undefined;
  /** `edit` only: the reviewer's own rationale (1 to 2000 characters). Absent keeps the AI's. */
  editedRationale?: string | undefined;
  /** The review's version (`DomainScoreResponse.version`). */
  expectedVersion: number;
}

// ── committee summary (task committeeSummary, T23; D-49) ──
//
// The analyst asks for a one-page DRAFT summary of the request for the committee, and confirms it (accept, edit or reject). The
// submitter sees the summary only once it is confirmed, never a draft.
//
// Routes:
//   POST /api/submissions/{id}/ai-jobs                        {task:'committeeSummary'}  -> 202 RequestAiJobResponse
//   GET  /api/submissions/{id}/committee-summary              -> 200 CommitteeSummaryResponse  (a BA or an admin)
//   POST /api/submissions/{id}/committee-summary/decision     DecideSummaryRequest -> 200 CommitteeSummaryResponse  (a BA or an admin)
// Errors: 403 FORBIDDEN, 409 WRONG_STAGE (the summary is for the governance stage), 409 JOB_ALREADY_RUNNING, 409 CONFLICT (stale
// `expectedVersion` with `error.currentVersion`, or the draft was already dealt with or replaced), 400 VALIDATION (empty or too long).

/** Longest summary kept (characters): about one page. */
export const MAX_SUMMARY_LENGTH = 4000;

export interface SummaryDraftView {
  suggestionId: string;
  jobId: string;
  text: string;
  /** Passages copied word for word from the request that the summary rests on. */
  quotes: string[];
  /**
   * Combined insights for governance (`committeeSummary@2`): `version`, `points`, `differences` and `nothingYet` sit here, at the top
   * level, when the stored draft is version 2. Absent for version 1. `text` and `quotes` are the same as for version 1.
   */
  version?: 2;
  points?: InsightPoint[];
  differences?: InsightDifference[];
  nothingYet?: InsightNothingYet[];
  status: 'pending';
}

export interface ConfirmedSummaryView {
  text: string;
  confirmedBy: string;
  confirmedAt: IsoTimestamp;
  edited: boolean;
  /** Who edits it on this request type, in words inside a sentence ("the intake coordinator"). Absent from an older server. */
  editor?: string;
  /** As on `ConfirmedScoreView`. */
  outdated?: boolean;
  outdatedLabel?: string;
  /**
   * As on `SummaryDraftView`: present only when the confirmed text is the unedited version 2 draft. A summary the lead edited carries
   * none of these, because the structure would no longer match the confirmed text.
   */
  version?: 2;
  points?: InsightPoint[];
  differences?: InsightDifference[];
  nothingYet?: InsightNothingYet[];
}

export interface CommitteeSummaryResponse {
  submissionId: string;
  /** The request's version: send it as `expectedVersion` on the decision. */
  version: number;
  /** Whether a draft can be asked for now, and why not in words. */
  request: ReviewActionState;
  /** Whether the pending draft can be confirmed now, and why not in words. */
  confirm: ReviewActionState;
  draft?: SummaryDraftView;
  confirmed?: ConfirmedSummaryView;
}

export interface DecideSummaryRequest {
  suggestionId: string;
  decision: 'accept' | 'edit' | 'reject';
  /** `edit` only: the analyst's own text (1 to 4000 characters). */
  editedText?: string | undefined;
  expectedVersion: number;
}
