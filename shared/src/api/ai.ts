// AI API (ARCH "AI job design", "API surface"): request a job, poll it, list the suggestions it produced,
// decide one. Pure types and one pure message table: the server and the browser both import them.
//
// Routes:
//   POST /api/submissions/{id}/ai-jobs                          RequestAiJobRequest  -> 202 RequestAiJobResponse
//   GET  /api/submissions/{id}/ai-jobs/{jobId}                  -> 200 AiJobResponse
//   GET  /api/submissions/{id}/ai-suggestions                   -> 200 AiSuggestionsResponse
//   POST /api/submissions/{id}/ai-suggestions/{sid}/decision    DecideSuggestionRequest -> 200 DecideSuggestionResponse
//   POST /api/submissions/{id}/ai-suggestions/decisions         DecideSuggestionsBatchRequest -> 200 DecideSuggestionsBatchResponse
//
// Errors (see ErrorCode): 400 VALIDATION, 403 FORBIDDEN, 404 NOT_FOUND, 409 WRONG_STAGE (not with you any
// more), 409 JOB_ALREADY_RUNNING, 409 CONFLICT (stale `expectedVersion`, carries currentVersion; or the
// suggestion was already decided), 409 WOULD_OVERWRITE (accept or edit over an answer you typed, send
// `replaceExisting: true` after asking), 409 REQUIREMENT_UNMET (that kind of AI help is not available yet).
import type { AnswerValue, AiTaskKind, DomainId, QuestionId } from '../definitions/types.ts';
import type { IsoTimestamp } from '../ports/models.ts';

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
  /** Reviewer scoring only. */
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
  status: AiSuggestionStatus;
  decidedAt?: IsoTimestamp;
  /** For `edited`: the value the person saved instead. */
  editedValue?: AnswerValue;
}

/** Pending suggestions of the latest run, plus the ones already decided. Replaced suggestions are not listed. */
export interface AiSuggestionsResponse {
  items: AiSuggestionResponse[];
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
