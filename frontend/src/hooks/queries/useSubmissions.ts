import type { AnswerValue } from '@intake/shared/definitions/types';
import type { CreateSubmissionRequest, SaveAnswersRequest, SubmissionResponse } from '@intake/shared/api/submissions';
import { keepPreviousData, useMutation, useQuery, useQueryClient, type Query } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { openAsk } from '../openAsk.ts';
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
 * `refetchInterval`: only for a page with no form (`useFollowedSubmission`).
 */
export function useSubmission(id: string | undefined, refetchInterval: (q: Query<SubmissionResponse>) => number | false = () => false) {
  const qc = useQueryClient();
  const cachedAtOpen = useState(() => qc.getQueryState(SUBMISSION_QUERY_KEY(id ?? ''))?.dataUpdatedAt)[0];
  const query = useQuery({
    queryKey: SUBMISSION_QUERY_KEY(id ?? ''),
    queryFn: () => submissionService.get(id ?? ''),
    enabled: id !== undefined && id !== '',
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchInterval,
    // The form takes its starting answers once: a re-read after the connection came back would change nothing it shows,
    // and a failed one must not replace a form that holds typed answers (W1).
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  if (cachedAtOpen !== undefined && query.dataUpdatedAt === cachedAtOpen) {
    if (query.isFetching) return { ...query, data: undefined, isPending: true, isSuccess: false, isError: false, status: 'pending' } as unknown as typeof query;
    // The read made since the page opened failed: the copy cached before is still not shown.
    if (query.isError) return { ...query, data: undefined } as unknown as typeof query;
  }
  return query;
}

/**
 * Reads the request's answers and version as the server holds them now, for autosave to refresh what it did not send
 * (after a stale-version conflict). Not written to the cache: the form's starting answers are taken once. `askedAt`: the question that waits for
 * the person now; when it is not the one the form was opened for, `show` gives what was read to the page, which draws itself anew.
 */
export function useReadCurrentAnswers(id: string) {
  const qc = useQueryClient();
  return useCallback(async () => {
    const res = await submissionService.get(id);
    if (res.audience !== 'submitter') return undefined;
    const answers: Record<string, AnswerValue | undefined> = {};
    for (const [qid, a] of Object.entries(res.view.answers)) answers[qid] = a.value;
    const show = (): void => void qc.setQueryData<SubmissionResponse>(SUBMISSION_QUERY_KEY(id), res);
    return { answers, version: res.version, askedAt: openAsk(res.view), show };
  }, [id, qc]);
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
  // `networkMode: 'always'`: offline, the save is tried and fails at once, so autosave says "Not saved. Trying again" (W10)
  // instead of waiting for ever for a connection the browser may have wrong.
  return useMutation({ networkMode: 'always', mutationFn: (body: SaveAnswersRequest) => submissionService.saveAnswers(submissionId, body) });
}

/** A workflow step (`submit`, `respondInfo`, `withdraw`). Refreshes the lists and the request. */
export function useTransition(submissionId: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: (body: SubmitTransitionRequest) => submissionService.transition(submissionId, body),
    onSuccess: async (res) => {
      qc.setQueryData<SubmissionResponse>(SUBMISSION_QUERY_KEY(submissionId), res.submission);
      await qc.invalidateQueries({ queryKey: MY_SUBMISSIONS_QUERY_KEY });
    },
  });
}

/**
 * A request's number and title from "your requests" already in the query cache (what Home read). The page a row opens draws its heading from
 * this in its first commit, so the title can travel from the row (moment 1). Never from the address or storage; absent when no list holds it.
 */
export function useListedMine(id: string): { reference?: string | undefined; title: string } | undefined {
  const qc = useQueryClient();
  for (const [, data] of qc.getQueriesData<{ items?: readonly { id: string; reference?: string | undefined; title: string }[] }>({ queryKey: MY_SUBMISSIONS_QUERY_KEY })) {
    const hit = data?.items?.find((i) => i.id === id);
    if (hit) return { reference: hit.reference, title: hit.title };
  }
  return undefined;
}
