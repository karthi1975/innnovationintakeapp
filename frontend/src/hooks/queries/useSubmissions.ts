import type { CreateSubmissionRequest, SaveAnswersRequest, SubmissionResponse } from '@intake/shared/api/submissions';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { submissionService, type SubmitTransitionRequest } from '../../services/submissionService.ts';

export const MY_SUBMISSIONS_QUERY_KEY = ['submissions', 'mine'] as const;
export const SUBMISSION_QUERY_KEY = (id: string) => ['submissions', 'detail', id] as const;
export const SUBMISSION_HISTORY_QUERY_KEY = (id: string) => ['submissions', 'history', id] as const;

/** How many requests "Your requests" shows on a page, and how many history events the request page shows. */
export const REQUESTS_PAGE_SIZE = 10;
export const HISTORY_PAGE_SIZE = 20;
/** What "Waiting for you" looks at: the first requests, newest first (an attention list of its own comes later). */
const WAITING_WINDOW = 50;

/** "Your requests": one page of `GET /api/submissions?scope=mine&limit&cursor`. The earlier page stays until the next arrives. */
export function useMySubmissionsPage(cursor: string | undefined) {
  return useQuery({
    queryKey: [...MY_SUBMISSIONS_QUERY_KEY, 'page', cursor ?? 'first'] as const,
    queryFn: () => submissionService.listMine({ limit: REQUESTS_PAGE_SIZE, cursor }),
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  });
}

/** "Waiting for you" is worked out from the first requests whatever page "Your requests" is on. */
export function useWaitingSubmissions() {
  return useQuery({
    queryKey: [...MY_SUBMISSIONS_QUERY_KEY, 'waiting'] as const,
    queryFn: () => submissionService.listMine({ limit: WAITING_WINDOW }),
    staleTime: 15_000,
  });
}

/** The request's history, one page at a time (oldest first). */
export function useSubmissionHistory(id: string, cursor: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...SUBMISSION_HISTORY_QUERY_KEY(id), cursor ?? 'first'] as const,
    queryFn: () => submissionService.history(id, { limit: HISTORY_PAGE_SIZE, cursor }),
    enabled,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  });
}

/**
 * One request as its owner sees it. A copy cached before this page opened (the describe page saved the
 * narrative after it was read) is never shown: the page waits for a read made since it opened, because
 * the form takes its starting answers once. Later refetches (window focus) are shown as they arrive.
 */
export function useSubmission(id: string | undefined) {
  const qc = useQueryClient();
  const cachedAtOpen = useState(() => qc.getQueryState(SUBMISSION_QUERY_KEY(id ?? ''))?.dataUpdatedAt)[0];
  const query = useQuery({
    queryKey: SUBMISSION_QUERY_KEY(id ?? ''),
    queryFn: () => submissionService.get(id ?? ''),
    enabled: id !== undefined && id !== '',
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
  });
  if (cachedAtOpen !== undefined && query.dataUpdatedAt === cachedAtOpen && query.isFetching) {
    return { ...query, data: undefined, isPending: true, isSuccess: false, isError: false, status: 'pending' } as unknown as typeof query;
  }
  return query;
}

export function useCreateSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateSubmissionRequest) => submissionService.create(body),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: MY_SUBMISSIONS_QUERY_KEY });
    },
  });
}

/** One answers save. Autosave (`useAutosave`) owns when to call it and how to retry. */
export function useSaveAnswers(submissionId: string) {
  return useMutation({ mutationFn: (body: SaveAnswersRequest) => submissionService.saveAnswers(submissionId, body) });
}

/** A workflow step (`submit`, `respondInfo`, `withdraw`). Refreshes the lists and the request. */
export function useTransition(submissionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SubmitTransitionRequest) => submissionService.transition(submissionId, body),
    onSuccess: async (res) => {
      qc.setQueryData<SubmissionResponse>(SUBMISSION_QUERY_KEY(submissionId), res.submission);
      await qc.invalidateQueries({ queryKey: MY_SUBMISSIONS_QUERY_KEY });
    },
  });
}
