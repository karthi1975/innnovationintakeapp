/**
 * AI mode's narrow interface (D-51, D-23, AI-1..AI-5). The screens depend only on `AiPrefillClient`;
 * `httpAiPrefillClient` implements it against the AI routes (`shared/src/api/ai.ts`). There is no fake AI in
 * the running app: when the server reports a failed job, or cannot be reached, the screens show the cause.
 * Unit tests inject a test double of `AiPrefillClient`.
 */
import { AI_ERROR_MESSAGES, aiErrorMessage } from '@intake/shared/api/ai';
import type {
  AiJobResponse,
  AiSuggestionResponse,
  AiSuggestionsResponse,
  DecideSuggestionRequest,
  DecideSuggestionResponse,
  DecideSuggestionsBatchItem,
  DecideSuggestionsBatchRequest,
  DecideSuggestionsBatchResponse,
  RequestAiJobRequest,
  RequestAiJobResponse,
} from '@intake/shared/api/ai';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import type { AiCheckItem } from '@intake/shared/engine/checks/index';
import { endpoints } from '../config/api.ts';
import { get, post } from './api.ts';
import { toApiFailure } from './submissionService.ts';

export type AiJobStatus = { state: 'working' } | { state: 'done'; kept?: number } | { state: 'failed'; cause: string };

export interface AiSuggestion {
  id: string;
  questionId: QuestionId;
  /** The proposed answer. It is NOT an answer until the person accepts or edits it. */
  value: AnswerValue;
  /** The words of the person's own description the suggestion was drawn from (AI-1). */
  quote: string;
  /** The AI found nothing about this in the person's words and proposes "Unsure" (the quote is empty). */
  notStated?: boolean;
  /** The words may mean this answer (it would remove a domain, so AI does not suggest it): the person may choose it. */
  mayMean?: { value: AnswerValue; valueLabel?: string; quote: string };
  /** `proposed` until the person decides. */
  status: 'proposed' | 'accepted' | 'edited' | 'rejected';
  /** `doorDraft@2` only: a brief point or a comparison with a past request (not an answer). The door screens read them through `doorService`. */
  kind?: 'brief' | 'comparison';
  text?: string;
  point?: string;
  requestId?: string;
  quoteHere?: string;
  quoteThere?: string;
}

export type AiDecision = 'accept' | 'edit' | 'reject';

export interface AiDecideInput {
  submissionId: string;
  suggestionId: string;
  decision: AiDecision;
  /** `edit`: the answer the person saved instead. */
  editedValue?: AnswerValue;
  /** `accept` and `edit` write an answer, so they carry the version the page last saw. */
  expectedVersion?: number;
  /** The person agreed to replace an answer they typed. */
  replaceExisting?: boolean;
}

/** What "Accept all" gets back: the version to save against next, who was filled, and who was left with the reason. */
export type AiBatchResult = DecideSuggestionsBatchResponse;
export type AiBatchDecision = DecideSuggestionsBatchItem;

/** The AI checks stored for the request (C2): `enabled` is false when the request type does not ask for them. */
export interface AiChecks {
  enabled: boolean;
  items: AiCheckItem[];
}

export interface AiPrefillClient {
  /**
   * Optional (a client without it never runs AI checks). Starts a run that reads the saved description and raises checks. Resolves with
   * the job to poll, or `running` when one is already running; rejects when it cannot start (the word checks still stand).
   */
  requestChecks?(input: { submissionId: string }): Promise<{ jobId: string } | 'running'>;
  /** Optional. The stored AI checks and whether this request type asks for them. */
  listChecks?(input: { submissionId: string }): Promise<AiChecks>;
  /** Starts a prefill job from the person's text. Resolves with the job to poll; rejects with the reason in `aiFailureCause`. */
  requestPrefill(input: { submissionId: string; narrative: string }): Promise<{ jobId: string }>;
  /** Where a job is up to. A `failed` job carries the cause in words. */
  getJobStatus(input: { submissionId: string; jobId: string }): Promise<AiJobStatus>;
  /** Every suggestion for the request. */
  listSuggestions(input: { submissionId: string }): Promise<AiSuggestion[]>;
  /**
   * Records the person's decision. `accept` and `edit` also write the answer on the server and answer with
   * the new request version; `reject` writes nothing. A 409 `WOULD_OVERWRITE` / `CONFLICT` rejects (see `aiDecisionProblem`).
   */
  decide(input: AiDecideInput): Promise<{ version: number | undefined }>;
  /**
   * Decides many suggestions in one step ("Accept all"). Each is applied or skipped with a reason; a typed
   * answer is never replaced. A 409 `CONFLICT` rejects with `currentVersion` (see `toApiFailure`).
   */
  decideMany(input: { submissionId: string; expectedVersion: number; decisions: AiBatchDecision[] }): Promise<AiBatchResult>;
}

const STATUS: Record<AiSuggestionResponse['status'], AiSuggestion['status']> = {
  pending: 'proposed',
  accepted: 'accepted',
  edited: 'edited',
  rejected: 'rejected',
};

/** Where any AI job is up to (prefill, or a staff task). A `failed` job carries the cause in words. */
export async function readJobStatus(submissionId: string, jobId: string): Promise<AiJobStatus> {
  const job = await get<AiJobResponse>(endpoints.aiJob(submissionId, jobId));
  if (job.status === 'succeeded') return job.suggestionCount === undefined ? { state: 'done' } : { state: 'done', kept: job.suggestionCount };
  if (job.status === 'failed') return { state: 'failed', cause: job.cause ?? (job.errorCode ? aiErrorMessage(job.errorCode) : AI_ERROR_MESSAGES.unavailable) };
  return { state: 'working' };
}

export const httpAiPrefillClient: AiPrefillClient = {
  async requestPrefill({ submissionId, narrative }) {
    const body: RequestAiJobRequest = { task: 'prefill', narrative };
    const res = await post<RequestAiJobResponse>(endpoints.aiJobs(submissionId), body, { harmless: true });
    return { jobId: res.jobId };
  },
  async requestChecks({ submissionId }) {
    const body: RequestAiJobRequest = { task: 'prefill' };
    try {
      const res = await post<RequestAiJobResponse>(endpoints.aiJobs(submissionId), body, { harmless: true });
      return { jobId: res.jobId };
    } catch (error) {
      if (toApiFailure(error).code === 'JOB_ALREADY_RUNNING') return 'running';
      throw error;
    }
  },
  async listChecks({ submissionId }) {
    const res = await get<AiSuggestionsResponse>(endpoints.aiSuggestions(submissionId));
    return { enabled: res.checks?.enabled === true, items: (res.checks?.items ?? []).map((c) => ({ questionId: c.questionId, answer: c.answer, suggested: c.suggested, quote: c.quote, sourceQuestionId: c.sourceQuestionId, descriptionHash: c.descriptionHash })) };
  },
  getJobStatus: ({ submissionId, jobId }) => readJobStatus(submissionId, jobId),
  async listSuggestions({ submissionId }) {
    const res = await get<AiSuggestionsResponse>(endpoints.aiSuggestions(submissionId));
    return res.items.map((s) => ({ id: s.id, questionId: s.questionId, value: s.editedValue ?? s.proposedValue, quote: s.quote, ...(s.notStated === true ? { notStated: true } : {}), ...(s.mayMean !== undefined ? { mayMean: s.mayMean } : {}), status: STATUS[s.status] }));
  },
  async decide({ submissionId, suggestionId, decision, editedValue, expectedVersion, replaceExisting }) {
    const body: DecideSuggestionRequest = { decision, editedValue, expectedVersion, replaceExisting };
    const res = await post<DecideSuggestionResponse>(endpoints.aiDecision(submissionId, suggestionId), body);
    return { version: res.version };
  },
  async decideMany({ submissionId, expectedVersion, decisions }) {
    const body: DecideSuggestionsBatchRequest = { expectedVersion, decisions };
    return post<DecideSuggestionsBatchResponse>(endpoints.aiDecisions(submissionId), body);
  },
};

/** The reason an AI call failed, in the person's words. Every one ends by pointing at the manual path. */
export function aiFailureCause(error: unknown): string {
  const f = toApiFailure(error);
  if (f.network) return AI_ERROR_MESSAGES.unavailable;
  if (f.code === 'JOB_ALREADY_RUNNING') return 'Suggestions are already being prepared for this request. Wait a minute and try again, or answer the questions yourself.';
  if (f.code === 'VALIDATION') return `${f.error?.fieldErrors?.['narrative']?.[0] ?? 'Your description could not be used.'} Change it and try again, or answer the questions yourself.`;
  if (f.code === 'WRONG_STAGE' || f.code === 'FORBIDDEN') return 'This request can no longer be changed here. You can read it on its page.';
  if (f.code === 'REQUIREMENT_UNMET') return 'AI help is not available for this kind of request yet. You can answer the questions yourself.';
  if (f.status === 503) return AI_ERROR_MESSAGES.unavailable;
  return AI_ERROR_MESSAGES.unavailable;
}
