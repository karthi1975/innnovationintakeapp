/**
 * IT domain review data: the domain queue (25 to a page, D-52), the review page and its writes, and the
 * governance steps. A review has its own version (apart from the request's), so a sign-off by one domain never
 * conflicts with another's. Every write answers with the review as it now stands, and that is applied to the page.
 */
import type { DomainQueueItem, DomainQueueResponse, DomainReviewDetail, ReviewStatus } from '@intake/shared/api/review';
import type { SaveAnswersRequest, TransitionRequest } from '@intake/shared/api/submissions';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { domainService } from '../../services/domainService.ts';
import { submissionService } from '../../services/submissionService.ts';
import { listsChanged } from './listsChanged.ts';
import { WORKSPACE_SUBMISSION_KEY, WORKSPACE_VIEW_KEY } from './useWorkspace.ts';

export const DOMAIN_QUEUE_PAGE_SIZE = 25;
/** The open work of a domain is read in pages of the most the server gives, up to this many requests of each kind. */
const WORK_PAGE = 50;
const WORK_CAP = 200;
export const DOMAIN_QUEUE_KEY = (typeId: string, domain: string) => ['domainQueue', typeId, domain] as const;
export const REVIEW_KEY = (id: string, domain: string) => ['review', id, domain] as const;

/** One page of the requests routed to one domain, one status at a time. The earlier page stays until the next arrives. */
export function useDomainQueue(typeId: string | undefined, domain: string | undefined, status: ReviewStatus, cursor: string | undefined, enabled = true) {
  return useQuery<DomainQueueResponse>({
    queryKey: [...DOMAIN_QUEUE_KEY(typeId ?? '', domain ?? ''), status, cursor ?? 'first'] as const,
    queryFn: () => domainService.queue(typeId ?? '', domain ?? '', { status, cursor, limit: DOMAIN_QUEUE_PAGE_SIZE }),
    enabled: enabled && typeId !== undefined && domain !== undefined,
    staleTime: 15_000,
    // Coming back to the queue after a step, the list is read again at once.
    refetchOnMount: 'always',
    placeholderData: keepPreviousData,
  });
}

export interface DomainWork {
  /** Waiting for review and needs another look, oldest first. */
  items: DomainQueueItem[];
  counts: DomainQueueResponse['counts'];
  domain: DomainQueueResponse['domain'];
  /** More than the page cap exist: the oldest are shown. */
  cut: boolean;
}

async function readAll(typeId: string, domain: string, status: ReviewStatus): Promise<{ items: DomainQueueItem[]; first: DomainQueueResponse; cut: boolean }> {
  let cursor: string | undefined;
  let first: DomainQueueResponse | undefined;
  const items: DomainQueueItem[] = [];
  do {
    const page = await domainService.queue(typeId, domain, { status, cursor, limit: WORK_PAGE });
    first ??= page;
    items.push(...page.items);
    cursor = page.cursor;
  } while (cursor !== undefined && items.length < WORK_CAP);
  return { items, first, cut: cursor !== undefined };
}

/**
 * What needs this domain: the two kinds of open review ("waiting for review", "needs another look"), merged and oldest first. One read of
 * each; finished requests are not read here. Read again when the window comes back to the front, and once a minute.
 */
export function useDomainWork(typeId: string | undefined, domain: string | undefined) {
  return useQuery<DomainWork>({
    ...domainWorkOptions(typeId ?? '', domain ?? ''),
    enabled: typeId !== undefined && domain !== undefined,
    // Coming back to the queue after a step (a sign-off, a withdrawal), the list is read again at once, not when it is 15 seconds old.
    refetchOnMount: 'always',
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** The key and the read of one domain's open work, so that the command bar shares the queue's cache and asks no differently. */
export const domainWorkOptions = (typeId: string, domain: string) => ({
  queryKey: [...DOMAIN_QUEUE_KEY(typeId, domain), 'work'] as const,
  queryFn: async (): Promise<DomainWork> => {
    const [awaiting, again] = await Promise.all([readAll(typeId, domain, 'awaiting'), readAll(typeId, domain, 'needsReReview')]);
    const items = [...awaiting.items, ...again.items].sort((a, b) => a.openedAt.localeCompare(b.openedAt) || a.id.localeCompare(b.id));
    return { items, counts: again.first.counts, domain: awaiting.first.domain, cut: awaiting.cut || again.cut };
  },
  staleTime: 15_000,
});

/**
 * "Assign to me" from the queue. The queue row carries the review's own version, so the assignment is made against it
 * without reading the review first; if it changed since, the server says so (409) and the list is read again.
 */
export function useAssignFromQueue(typeId: string, domain: string) {
  const qc = useQueryClient();
  return useMutation({
    // `oid: null` lets the review go again: the way Undo puts an assignment back.
    mutationFn: ({ id, oid, version }: { id: string; oid: string | null; version: number }) => domainService.assign(id, domain, { oid, expectedVersion: version }),
    onSuccess: async (res, { id }) => {
      qc.setQueryData(REVIEW_KEY(id, domain), res.review);
      await qc.invalidateQueries({ queryKey: DOMAIN_QUEUE_KEY(typeId, domain) });
    },
    onError: async () => {
      await qc.invalidateQueries({ queryKey: DOMAIN_QUEUE_KEY(typeId, domain) });
    },
  });
}

/**
 * The review for its page. What a write is conditional on is taken from what this page draws first, so a copy cached by an earlier visit is never
 * drawn: while the read made since the page opened is under way the page is loading, and if that read fails the page says so (with a way to try
 * again) instead of showing the old copy with its old version.
 */
export function useReview(id: string, domain: string | undefined) {
  const qc = useQueryClient();
  const cachedAtOpen = useState(() => qc.getQueryState(REVIEW_KEY(id, domain ?? ''))?.dataUpdatedAt)[0];
  const query = useQuery<DomainReviewDetail>({
    queryKey: REVIEW_KEY(id, domain ?? ''),
    queryFn: () => domainService.review(id, domain ?? ''),
    enabled: domain !== undefined && domain !== '',
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
  if (cachedAtOpen !== undefined && query.dataUpdatedAt === cachedAtOpen) {
    if (query.isFetching) return { ...query, data: undefined, isPending: true, isSuccess: false, isError: false, status: 'pending' } as unknown as typeof query;
    if (query.isError) return { ...query, data: undefined } as unknown as typeof query;
  }
  return query;
}

/** The reviewer's writes. Each is conditional on the review's version, which the caller reads from the page. */
export function useReviewActions(id: string, domain: string) {
  const qc = useQueryClient();
  const apply = (review: DomainReviewDetail): void => {
    qc.setQueryData(REVIEW_KEY(id, domain), review);
    // The review's status, its assignee or its version moved: the queue (and the finished fold, and Home) read again.
    void listsChanged(qc);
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
      onSuccess: async () => {
        await Promise.all([reread(), listsChanged(qc)]);
      },
    }),
  };
}

/** The governance page's writes: save the decision, then take a step (record the decision, or reopen it). Sending to governance is on the coordinator's page. */
export function useGovernanceActions(id: string) {
  const qc = useQueryClient();
  // The insights button's reasons depend on the stage ('ai' 'summary', as SUMMARY_KEY in useAiStaff), so they are read again too.
  const reload = async (): Promise<void> => {
    await Promise.all([qc.invalidateQueries({ queryKey: WORKSPACE_SUBMISSION_KEY(id) }), qc.invalidateQueries({ queryKey: WORKSPACE_VIEW_KEY(id) }), qc.invalidateQueries({ queryKey: ['review', id] }), qc.invalidateQueries({ queryKey: ['ai', 'summary', id] }), listsChanged(qc)]);
  };
  return {
    save: useMutation({ mutationFn: (body: SaveAnswersRequest) => submissionService.saveAnswers(id, body) }),
    record: useMutation({ mutationFn: (body: TransitionRequest) => submissionService.transition(id, body), onSuccess: reload }),
  };
}
