// The lists the command bar reads, only while it is open, and only the ones this person may already read: the work list for intake staff,
// the open reviews of each of their IT domains for a reviewer. Nothing typed is ever part of a key or a request.
import type { DomainQueueItem } from '@intake/shared/api/review';
import type { WorkItem } from '@intake/shared/api/workspace';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { domainWorkOptions, type DomainWork } from '../../hooks/queries/useDomains.ts';
import { isStaff, useMe } from '../../hooks/queries/useMe.ts';
import { TYPES_QUERY_KEY } from '../../hooks/queries/useTypes.ts';
import { mineChanged } from '../../hooks/queries/listsChanged.ts';
import { WORK_KEY } from '../../hooks/queries/useQueues.ts';
import { WORKSPACE_SUBMISSION_KEY, WORKSPACE_VIEW_KEY } from '../../hooks/queries/useWorkspace.ts';
import { recordBarAssign, recordStep, reviewScope } from '../../hooks/stepRecord.ts';
import { domainService } from '../../services/domainService.ts';
import { queueService } from '../../services/queueService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { typesService } from '../../services/typesService.ts';

export type DataState = 'loading' | 'failed' | 'ready';

export interface CommandData {
  state: DataState;
  work: WorkItem[];
  reviews: DomainQueueItem[];
  /** The label of each domain, for the words after assigning a review. */
  domainLabels: ReadonlyMap<string, string>;
  /** A list the server cut short (more requests than it sends): a whole reference number still finds the rest. */
  cut: boolean;
  /** Some list was read; none holds anything. */
  empty: boolean;
  retry: () => void;
}

export function useCommandData(open: boolean): CommandData {
  const me = useMe();
  const staff = me.data !== undefined && isStaff(me.data.roles);
  const domains = me.data?.domains ?? [];
  const types = useQuery({ queryKey: TYPES_QUERY_KEY, queryFn: typesService.list, staleTime: 60_000, enabled: open });
  const typeIds = (types.data ?? []).filter((t) => t.publishedVersion !== null).map((t) => t.id);
  const readsWork = open && staff;
  const readsReviews = open && domains.length > 0;
  const work = useQueries({
    queries: typeIds.map((typeId) => ({ queryKey: WORK_KEY(typeId, false), queryFn: () => queueService.work(typeId, false), staleTime: 15_000, enabled: readsWork })),
  });
  const pairs = typeIds.flatMap((typeId) => domains.map((domain) => ({ typeId, domain })));
  const reviews = useQueries({ queries: pairs.map(({ typeId, domain }) => ({ ...domainWorkOptions(typeId, domain), enabled: readsReviews })) });

  const results = [...(readsWork ? work : []), ...(readsReviews ? reviews : [])];
  const failed = open && (types.isError || results.some((r) => r.isError && r.data === undefined));
  const loading = open && !failed && (types.isPending || results.some((r) => r.isPending));
  const workItems = (readsWork ? work : []).flatMap((r) => r.data?.items ?? []);
  const reviewItems = (readsReviews ? reviews : []).flatMap((r) => (r.data as DomainWork | undefined)?.items ?? []);
  const labels = new Map<string, string>();
  for (const r of readsReviews ? reviews : []) if (r.data) labels.set(r.data.domain.id, r.data.domain.label);
  const cut = (readsWork ? work : []).some((r) => r.data?.truncated === true) || (readsReviews ? reviews : []).some((r) => (r.data as DomainWork | undefined)?.cut === true);
  return {
    cut,
    state: failed ? 'failed' : loading ? 'loading' : 'ready',
    work: workItems,
    reviews: reviewItems,
    domainLabels: labels,
    empty: !failed && !loading && workItems.length === 0 && reviewItems.length === 0,
    retry: () => {
      if (types.isError) void types.refetch();
      for (const r of results) if (r.isError) void r.refetch();
    },
  };
}

export type AssignOutcome = { ok: true; words: string } | { ok: false; title: string; text: string };

/** "Assign to me", the one write: the same call, words and handling of somebody else having taken it as the queue pages. */
export function useCommandAssign(domainLabels: ReadonlyMap<string, string>) {
  const qc = useQueryClient();
  const me = useMe();
  const m = useMutation({
    mutationFn: async (does: { source: 'work'; item: WorkItem } | { source: 'review'; item: DomainQueueItem }): Promise<AssignOutcome> => {
      const oid = me.data?.oid;
      const item = does.item;
      const name = item.reference ?? item.title;
      const failure = (error: unknown): AssignOutcome => ({
        ok: false,
        title: `${name} was not assigned to you.`,
        text: toApiFailure(error).status === 409 ? 'You did not get it. Somebody changed it first.' : 'Nothing changed. Try again in a moment.',
      });
      if (!oid) return { ok: false, title: `${name} was not assigned to you.`, text: 'Nothing changed. Try again in a moment.' };
      try {
        if (does.source === 'work') {
          const before = does.item.assignee;
          const res = await queueService.assign(item.id, { oid, expectedVersion: does.item.version });
          recordStep(item.id, res.version);
          recordBarAssign(item.id, res.version);
          qc.setQueryData(WORK_KEY(does.item.typeId, false), (old: { items: WorkItem[] } | undefined) =>
            old
              ? {
                  ...old,
                  items: old.items.map((i) => (i.id === item.id ? { ...i, assignedToMe: true, version: res.version, ...(res.assignee ? { assignee: res.assignee } : {}) } : i)),
                }
              : old,
          );
          mineChanged(qc);
          // The request's own page, if it is open, reads the new version: its next step must not be refused as somebody else's change.
          void qc.invalidateQueries({ queryKey: WORKSPACE_SUBMISSION_KEY(item.id) });
          void qc.invalidateQueries({ queryKey: WORKSPACE_VIEW_KEY(item.id) });
          return { ok: true, words: before ? `Taken over from ${before.name}.` : 'Assigned to you.' };
        }
        const review = does.item;
        const res = await domainService.assign(review.id, review.domain, { oid, expectedVersion: review.version });
        recordStep(review.id, res.review.version, reviewScope(review.domain));
        recordBarAssign(review.id, res.review.version, reviewScope(review.domain));
        await qc.invalidateQueries({ queryKey: ['domainQueue', review.typeId, review.domain] });
        void qc.invalidateQueries({ queryKey: ['review', review.id] });
        return {
          ok: true,
          words:
            review.assignee && !review.assignedToMe
              ? `Taken over from ${review.assignee.name}.`
              : `Assigned to you. Anyone in ${domainLabels.get(review.domain) ?? 'this domain'} can still sign off.`,
        };
      } catch (error) {
        // Somebody else changed it: the lists are read again so that what is shown is what is true.
        if (toApiFailure(error).status === 409) await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'queue' || q.queryKey[0] === 'domainQueue' });
        return failure(error);
      }
    },
  });
  return { assign: m.mutateAsync, busy: m.isPending };
}
