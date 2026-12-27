/**
 * The submitter API (T11): create, list mine, get, save answers, transition, mark seen. Returns typed
 * DTOs from `shared/`. Failures are turned into a plain `ApiFailure` by `toApiFailure`.
 */
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import type {
  ByReferenceResponse,
  CreateSubmissionRequest,
  CreateSubmissionResponse,
  HistoryResponse,
  MySubmissionsResponse,
  SaveAnswersRequest,
  SaveAnswersResponse,
  SeenResponse,
  SubmissionResponse,
  TransitionRequest,
  TransitionResponse,
} from '@intake/shared/api/submissions';
import axios from 'axios';
import { endpoints } from '../config/api.ts';
import { recordStep } from '../hooks/stepRecord.ts';
import { get, patch, post } from './api.ts';
import { WriteBlocked } from './writeGate.ts';

/**
 * A check the requester chose to keep (C2, ARCH-ai-assistance 2.2): the routing question and the cue phrase that raised it.
 * Sent with `submit`. Declared here because the shared `TransitionRequest` may not carry `keptChecks` yet; the two are compatible.
 */
export interface KeptCheck {
  questionId: string;
  phrase: string;
}
export type SubmitTransitionRequest = TransitionRequest & { keptChecks?: KeptCheck[] | undefined };

export interface PageParams {
  limit: number;
  cursor?: string | undefined;
}

export const submissionService = {
  create: (body: CreateSubmissionRequest): Promise<CreateSubmissionResponse> => post<CreateSubmissionResponse>(endpoints.submissions(), body),
  /** `GET /api/submissions?scope=mine&limit&cursor`: one page of the person's requests, newest first. */
  listMine: ({ limit, cursor }: PageParams): Promise<MySubmissionsResponse> =>
    get<MySubmissionsResponse>(endpoints.submissions(), { params: { scope: 'mine', limit, ...(cursor ? { cursor } : {}) } }),
  /** `GET /api/submissions/{id}/history?limit&cursor`: one page of the request's history, oldest first. */
  history: (id: string, { limit, cursor }: PageParams): Promise<HistoryResponse> =>
    get<HistoryResponse>(endpoints.submissionHistory(id), { params: { limit, ...(cursor ? { cursor } : {}) } }),
  /** `GET /api/submissions/by-reference/{ref}`: the request with that number, when the person may read it (404 for both "no such number" and "not yours"). */
  byReference: (reference: string): Promise<ByReferenceResponse> => get<ByReferenceResponse>(`/submissions/by-reference/${encodeURIComponent(reference)}`),
  get: (id: string): Promise<SubmissionResponse> => get<SubmissionResponse>(endpoints.submission(id)),
  saveAnswers: (id: string, body: SaveAnswersRequest): Promise<SaveAnswersResponse> => patch<SaveAnswersResponse>(endpoints.submissionAnswers(id), body, { keepsTrying: body.commit !== true }),
  // Every step a person takes on a request (the workspace, governance, a review) answers here: the step is recorded with the version the
  // server answered with, so a list can tell this person's own step from somebody else's change when they come back to it.
  transition: async (id: string, body: SubmitTransitionRequest): Promise<TransitionResponse> => {
    const res = await post<TransitionResponse>(endpoints.submissionTransitions(id), body);
    recordStep(id, res.submission.version);
    return res;
  },
  markSeen: (id: string): Promise<SeenResponse> => post<SeenResponse>(endpoints.submissionSeen(id), {}, { harmless: true }),
};

/** What a failed call means to the screens. */
export interface ApiFailure {
  /** No answer from the server (offline, timeout, proxy down). Worth retrying. */
  network: boolean;
  status?: number | undefined;
  code?: ErrorCode | undefined;
  message: string;
  error?: ApiErrorBody['error'] | undefined;
  /** True when trying the same call again later can succeed. */
  retryable: boolean;
}

export function toApiFailure(error: unknown): ApiFailure {
  // A write held back because the page is in doubt: nothing was sent, and it can go again once the page was read (a save tries again by itself).
  if (error instanceof WriteBlocked) return { network: false, message: error.message, retryable: true };
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === undefined) {
      return { network: true, message: 'We could not reach the server.', retryable: true };
    }
    const body = (error.response?.data as Partial<ApiErrorBody> | undefined)?.error;
    return {
      network: false,
      status,
      code: body?.code,
      message: body?.message ?? 'The server could not do that.',
      error: body,
      retryable: status >= 500 || status === 429 || status === 408,
    };
  }
  return { network: false, message: error instanceof Error ? error.message : 'Something went wrong.', retryable: false };
}

/** The server's refusal to send while a check has no answer (`CHECKS_UNANSWERED`), in words; undefined for any other failure. */
export function checksUnansweredMessage(failure: ApiFailure): string | undefined {
  if ((failure.code as string | undefined) !== 'CHECKS_UNANSWERED') return undefined;
  return 'Nothing was sent. One or more checks on the check page have no answer yet. For each one, choose Change my answer, or keep your answer, then send again.';
}
