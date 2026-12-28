/**
 * The work queue's data: one stage at a time, 25 to a page, paged by the server (D-52). Assigning is
 * optimistic: the row changes at once, the one write is made, and a failure puts the row back. The list is
 * not read again after a success (the response is applied to the row).
 */
import type { QueueItem, QueueResponse, WorkListResponse, WorkspaceView } from '@intake/shared/api/workspace';
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toApiFailure } from '../../services/submissionService.ts';
import { queueService } from '../../services/queueService.ts';
import { typesService } from '../../services/typesService.ts';
import { workspaceService } from '../../services/workspaceService.ts';
import { mineChanged } from './listsChanged.ts';
import { useMe } from './useMe.ts';

export const QUEUE_PAGE_SIZE = 25;
export const QUEUE_KEY = (typeId: string) => ['queue', typeId] as const;
const PAGE_KEY = (typeId: string, stage: string, mine: boolean, cursor: string | undefined) => ['queue', typeId, 'page', stage, mine, cursor ?? 'first'] as const;

export const STAFF_DEFINITION_QUERY_KEY = (typeId: string, version: number | undefined) => ['definition', 'staff', typeId, version ?? 'none'] as const;

/** The whole definition of a type, for staff: the stages (which have a queue) and the steps. */
export function useStaffDefinition(typeId: string | undefined, version: number | undefined) {
  return useQuery({
    queryKey: STAFF_DEFINITION_QUERY_KEY(typeId ?? '', version),
    queryFn: () => typesService.getStaffDefinition(typeId ?? '', version ?? 0),
    enabled: typeId !== undefined && typeId !== '' && version !== undefined,
    staleTime: Infinity,
  });
}

/** One page of one stage. The earlier page stays on screen while the next one loads. */
export function useQueuePage(typeId: string | undefined, stage: string | undefined, assignedToMe: boolean, cursor: string | undefined) {
  return useQuery({
    queryKey: PAGE_KEY(typeId ?? '', stage ?? '', assignedToMe, cursor),
    queryFn: () => queueService.list(typeId ?? '', stage ?? '', { limit: QUEUE_PAGE_SIZE, cursor, assignedToMe }),
    enabled: typeId !== undefined && stage !== undefined,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  });
}

/** How many requests each stage holds, from the `total` of a one-item read. A stage that fails just has no count. */
export function useStageCounts(typeId: string | undefined, stages: readonly string[]): ReadonlyMap<string, number | undefined> {
  const results = useQueries({
    queries: stages.map((stage) => ({
      queryKey: ['queue', typeId ?? '', 'count', stage] as const,
      queryFn: async () => (await queueService.list(typeId ?? '', stage, { limit: 1 })).total,
      enabled: typeId !== undefined,
      staleTime: 30_000,
    })),
  });
  return new Map(stages.map((s, i) => [s, results[i]?.data] as const));
}

interface Snapshot {
  key: QueryKey;
  data: QueueResponse | undefined;
}

export function useAssignToMe(typeId: string) {
  const qc = useQueryClient();
  const me = useMe();
  const pagesKey = [...QUEUE_KEY(typeId), 'page'] as const;
  const patchItem = (id: string, change: (i: QueueItem) => QueueItem): void => {
    qc.setQueriesData<QueueResponse>({ queryKey: pagesKey }, (old) => (old ? { ...old, items: old.items.map((i) => (i.id === id ? change(i) : i)) } : old));
  };
  return useMutation<Awaited<ReturnType<typeof queueService.assign>>, unknown, QueueItem, { snapshots: Snapshot[] }>({
    mutationFn: async (item) => {
      const oid = me.data?.oid;
      if (!oid) throw new Error('Not signed in.');
      return queueService.assign(item.id, { oid, expectedVersion: item.version });
    },
    onMutate: async (item) => {
      await qc.cancelQueries({ queryKey: pagesKey });
      const snapshots = qc.getQueriesData<QueueResponse>({ queryKey: pagesKey }).map(([key, data]) => ({ key, data }));
      patchItem(item.id, (i) => ({
        ...i,
        assignedToMe: true,
        assignee: { ...(me.data ? { oid: me.data.oid } : {}), name: me.data?.name ?? 'You' },
        attentionReason: 'Waiting for you',
      }));
      return { snapshots };
    },
    onError: (error, _item, ctx) => {
      for (const s of ctx?.snapshots ?? []) qc.setQueryData(s.key, s.data);
      // A request that changed meanwhile: read the page again so the row shows what is true.
      if (toApiFailure(error).status === 409) void qc.invalidateQueries({ queryKey: pagesKey });
    },
    onSuccess: (res, item) => {
      patchItem(item.id, (i) => ({ ...i, version: res.version, ...(res.assignee ? { assignee: res.assignee } : {}) }));
    },
    onSettled: () => mineChanged(qc),
  });
}

export const WORK_KEY = (typeId: string, mine: boolean) => ['queue', typeId, 'work', mine] as const;

/**
 * Every open request of a type, grouped by who is to act (`GET /api/queues/{typeId}/work`). It is read again every minute and when the
 * window comes back, but the page decides when a newer list is shown (a reader's rows never move by themselves). A server without the
 * route answers 404 once and is not asked again at once; the page then shows the old stage list.
 */
export function useWorkList(typeId: string | undefined, assignedToMe: boolean) {
  const qc = useQueryClient();
  return useQuery<WorkListResponse>({
    queryKey: WORK_KEY(typeId ?? '', assignedToMe),
    queryFn: () => queueService.work(typeId ?? '', assignedToMe),
    enabled: typeId !== undefined && typeId !== '',
    staleTime: 15_000,
    // Coming back to the list after a step, it is read again at once, so the step shows (and its row slides) without waiting for the minute.
    refetchOnMount: 'always',
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    // Everything else is retried as the app's one setting says; a missing route is not.
    retry: (count, error) => {
      if (toApiFailure(error).status === 404) return false;
      const set = qc.getDefaultOptions().queries?.retry;
      return typeof set === 'function' ? set(count, error) : typeof set === 'number' ? count < set : set === true ? true : set === false ? false : count < 3;
    },
  });
}

/** The workspace view of one request, for the preview. Only asked for when the preview needs words the list does not hold. */
export function useQueuePreview(id: string | undefined, enabled: boolean) {
  return useQuery<WorkspaceView>({
    queryKey: ['queue', 'preview', id ?? ''] as const,
    queryFn: () => workspaceService.get(id ?? ''),
    enabled: enabled && id !== undefined,
    staleTime: 15_000,
  });
}

/** Assigns a request to somebody, or back to nobody (the way Undo restores it). One write; nothing is changed on screen until it succeeds. */
export function useWorkAssign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, oid, name, expectedVersion }: { id: string; oid: string | null; name?: string; expectedVersion: number }) =>
      queueService.assign(id, { oid, ...(name !== undefined ? { name } : {}), expectedVersion }),
    onSettled: () => mineChanged(qc),
  });
}

/**
 * A request's number and title, from a list already in the query cache (the work list, a stage list, the domain queue). The page a row opens
 * draws its heading from this in its first commit, so the title can travel from the row; it is never taken from the address or from browser
 * storage. Absent when no list holds the request.
 */
export function useListedRequest(id: string): { reference?: string | undefined; title: string } | undefined {
  const qc = useQueryClient();
  for (const root of ['queue', 'domainQueue']) {
    for (const [, data] of qc.getQueriesData<{ items?: readonly { id: string; reference?: string | undefined; title: string }[] }>({ queryKey: [root] })) {
      const hit = data?.items?.find((i) => i.id === id);
      if (hit) return { reference: hit.reference, title: hit.title };
    }
  }
  return undefined;
}
