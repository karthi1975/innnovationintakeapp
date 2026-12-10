/**
 * The submitter API (T11): create, list mine, get, save answers, transition, mark seen. Returns typed
 * DTOs from `shared/`. Failures are turned into a plain `ApiFailure` by `toApiFailure`.
 */
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import type {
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
import { get, patch, post } from './api.ts';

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
  get: (id: string): Promise<SubmissionResponse> => get<SubmissionResponse>(endpoints.submission(id)),
  saveAnswers: (id: string, body: SaveAnswersRequest): Promise<SaveAnswersResponse> => patch<SaveAnswersResponse>(endpoints.submissionAnswers(id), body),
  transition: (id: string, body: TransitionRequest): Promise<TransitionResponse> => post<TransitionResponse>(endpoints.submissionTransitions(id), body),
  markSeen: (id: string): Promise<SeenResponse> => post<SeenResponse>(endpoints.submissionSeen(id), {}),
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
