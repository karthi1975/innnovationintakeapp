/**
 * IT domain review data: the domain queue (25 to a page, D-52), the review page and its writes, and the
 * governance steps. A review has its own version (apart from the request's), so a sign-off by one domain never
 * conflicts with another's. Every write answers with the review as it now stands, and that is applied to the page.
 */
import type { DomainQueueResponse, DomainReviewDetail, ReviewStatus } from '@intake/shared/api/review';
import type { SaveAnswersRequest, TransitionRequest } from '@intake/shared/api/submissions';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { domainService } from '../../services/domainService.ts';
import { submissionService } from '../../services/submissionService.ts';
import { WORKSPACE_SUBMISSION_KEY, WORKSPACE_VIEW_KEY } from './useWorkspace.ts';

export const DOMAIN_QUEUE_PAGE_SIZE = 25;
export const DOMAIN_QUEUE_KEY = (typeId: string, domain: string) => ['domainQueue', typeId, domain] as const;
export const REVIEW_KEY = (id: string, domain: string) => ['review', id, domain] as const;

/** One page of the requests routed to one domain, one status at a time. The earlier page stays until the next arrives. */
export function useDomainQueue(typeId: string | undefined, domain: string | undefined, status: ReviewStatus, cursor: string | undefined) {
  return useQuery<DomainQueueResponse>({
    queryKey: [...DOMAIN_QUEUE_KEY(typeId ?? '', domain ?? ''), status, cursor ?? 'first'] as const,
    queryFn: () => domainService.queue(typeId ?? '', domain ?? '', { status, cursor, limit: DOMAIN_QUEUE_PAGE_SIZE }),
    enabled: typeId !== undefined && domain !== undefined,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  });
}

/**
 * "Assign to me" from the queue. The queue row carries the review's own version, so the assignment is made against it
 * without reading the review first; if it changed since, the server says so (409) and the list is read again.
 */
export function useAssignFromQueue(typeId: string, domain: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, oid, version }: { id: string; oid: string; version: number }) => domainService.assign(id, domain, { oid, expectedVersion: version }),
    onSuccess: async (res, { id }) => {
      qc.setQueryData(REVIEW_KEY(id, domain), res.review);
      await qc.invalidateQueries({ queryKey: DOMAIN_QUEUE_KEY(typeId, domain) });
    },
    onError: async () => {
      await qc.invalidateQueries({ queryKey: DOMAIN_QUEUE_KEY(typeId, domain) });
    },
  });
}

export function useReview(id: string, domain: string | undefined) {
  return useQuery<DomainReviewDetail>({
    queryKey: REVIEW_KEY(id, domain ?? ''),
    queryFn: () => domainService.review(id, domain ?? ''),
    enabled: domain !== undefined && domain !== '',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
}

/** The reviewer's writes. Each is conditional on the review's version, which the caller reads from the page. */
export function useReviewActions(id: string, domain: string) {
  const qc = useQueryClient();
  const apply = (review: DomainReviewDetail): void => {
    qc.setQueryData(REVIEW_KEY(id, domain), review);
  };
  const reread = (): Promise<void> => qc.invalidateQueries({ queryKey: REVIEW_KEY(id, domain) });
  return {
    reread,
    assign: useMutation({
      mutationFn: (body: { oid: string | null; expectedVersion: number }) => domainService.assign(id, domain, body),
      onSuccess: (res) => apply(res.review),
    }),
    signOff: useMutation({
      mutationFn: (body: { comment?: string | undefined; expectedVersion: number }) => domainService.signOff(id, domain, body),
      onSuccess: (res) => apply(res.review),
    }),
    withdraw: useMutation({
      mutationFn: (body: { reason: string; expectedVersion: number }) => domainService.withdraw(id, domain, body),
      onSuccess: (res) => apply(res.review),
    }),
    flag: useMutation({
      mutationFn: (body: { reason: string }) => domainService.flag(id, domain, body),
      onSuccess: reread,
    }),
  };
}

/** The analyst's governance steps: send to governance, save the decision, record it. */
export function useGovernanceActions(id: string) {
  const qc = useQueryClient();
  // The insights button's reasons depend on the stage ('ai' 'summary', as SUMMARY_KEY in useAiStaff), so they are read again too.
  const reload = async (): Promise<void> => {
    await Promise.all([qc.invalidateQueries({ queryKey: WORKSPACE_SUBMISSION_KEY(id) }), qc.invalidateQueries({ queryKey: WORKSPACE_VIEW_KEY(id) }), qc.invalidateQueries({ queryKey: ['review', id] }), qc.invalidateQueries({ queryKey: ['ai', 'summary', id] })]);
  };
  return {
    send: useMutation({ mutationFn: (body: TransitionRequest) => submissionService.transition(id, body), onSuccess: reload }),
    save: useMutation({ mutationFn: (body: SaveAnswersRequest) => submissionService.saveAnswers(id, body) }),
    record: useMutation({ mutationFn: (body: TransitionRequest) => submissionService.transition(id, body), onSuccess: reload }),
  };
}
