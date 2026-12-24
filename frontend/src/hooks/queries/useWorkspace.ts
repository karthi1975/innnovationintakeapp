/**
 * The analyst's workspace for one request: the request as staff see it, the workspace view (carried-forward
 * proposals, routing, flags, undo), and the writes. Every write carries the version the caller last saw and
 * answers with the new one; the page keeps one version (the autosave's) so a step never uses a stale one.
 */
import type { SubmissionResponse, StaffSubmissionResponse, TransitionRequest } from '@intake/shared/api/submissions';
import type { ConfirmCarriedRequest, ResolveFlagRequest, RoutingAddRequest, RoutingClearRequest, RoutingDecideRequest, UndoRequest, WorkspaceView } from '@intake/shared/api/workspace';
import { listsChanged } from './listsChanged.ts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { DOORS_QUERY_KEY } from './useDoors.ts';
import { queueService } from '../../services/queueService.ts';
import { routingService } from '../../services/routingService.ts';
import { submissionService } from '../../services/submissionService.ts';
import { workspaceService } from '../../services/workspaceService.ts';

export const WORKSPACE_SUBMISSION_KEY = (id: string) => ['workspace', 'submission', id] as const;
export const WORKSPACE_VIEW_KEY = (id: string) => ['workspace', 'view', id] as const;

/**
 * The request itself: answers, the views that can be edited now, and the steps this person may take. A copy cached before this
 * page opened is never shown: the page waits for a read made since it opened, because the autosave takes its starting answers
 * and version once (the same rule as `useSubmission`). Reads after that (a step, "Reload") are shown as they arrive.
 */
export function useWorkspaceSubmission(id: string) {
  const qc = useQueryClient();
  const cachedAtOpen = useState(() => qc.getQueryState(WORKSPACE_SUBMISSION_KEY(id))?.dataUpdatedAt)[0];
  const query = useQuery<SubmissionResponse>({ queryKey: WORKSPACE_SUBMISSION_KEY(id), queryFn: () => submissionService.get(id), staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: false });
  if (cachedAtOpen !== undefined && query.dataUpdatedAt === cachedAtOpen) {
    if (query.isFetching) return { ...query, data: undefined, isPending: true, isSuccess: false, isError: false, status: 'pending' } as unknown as typeof query;
    // The read made since the page opened failed: the copy cached before is still not shown.
    if (query.isError) return { ...query, data: undefined } as unknown as typeof query;
  }
  return query;
}

/**
 * Reads the request's answers and version as the server holds them now, for autosave to refresh what it did not send after a stale
 * version (a colleague's answers). Not written to the cache: the form's starting answers are taken once.
 */
export function useReadCurrentStaffAnswers(id: string) {
  return useCallback(async () => {
    const res = await submissionService.get(id);
    if (!isStaffResponse(res)) return undefined;
    const answers: Record<string, AnswerValue | undefined> = { ...res.submission.answers };
    return { answers, version: res.version };
  }, [id]);
}

export function useWorkspaceView(id: string) {
  return useQuery<WorkspaceView>({ queryKey: WORKSPACE_VIEW_KEY(id), queryFn: () => workspaceService.get(id), staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: false });
}

export const isStaffResponse = (r: SubmissionResponse | undefined): r is StaffSubmissionResponse => r?.audience === 'staff';

/** The writes of the workspace. Each applies the server's answer to the cached view, so the screen needs no extra read. */
export function useWorkspaceActions(id: string) {
  const qc = useQueryClient();
  // A patch writes only what the response carries. The view's own `version` is never written from a response: it would then claim
  // to be the version of a view whose other parts were read earlier. It changes only when the whole view is read again.
  const patchView = (change: (w: WorkspaceView) => WorkspaceView): void => {
    qc.setQueryData<WorkspaceView>(WORKSPACE_VIEW_KEY(id), (w) => (w ? change(w) : w));
  };
  /** Read both again (after a step or an undo, which change the stage and what can be edited). */
  const reload = async (): Promise<void> => {
    await Promise.all([qc.invalidateQueries({ queryKey: WORKSPACE_VIEW_KEY(id) }), qc.invalidateQueries({ queryKey: WORKSPACE_SUBMISSION_KEY(id) }), listsChanged(qc)]);
  };

  /** What the person may do next depends on answers, routing and confirmations: ask for the steps again. */
  const refreshSteps = async (): Promise<void> => {
    await Promise.all([qc.invalidateQueries({ queryKey: WORKSPACE_SUBMISSION_KEY(id) }), listsChanged(qc)]);
  };

  /** Routing changed: which IT domains need something changed with it, so that list is read again too. */
  const refreshRouting = async (): Promise<void> => {
    await Promise.all([refreshSteps(), qc.invalidateQueries({ queryKey: DOORS_QUERY_KEY(id) })]);
  };

  const assignToMe = useMutation({
    mutationFn: async ({ oid, expectedVersion }: { oid: string; expectedVersion: number }) => queueService.assign(id, { oid, expectedVersion }),
    onSuccess: (res) => {
      patchView((w) => ({ ...w, ...(res.assignee ? { assignee: res.assignee, assignedToMe: true } : {}) }));
      void listsChanged(qc);
    },
  });
  const confirmCarried = useMutation({
    mutationFn: (body: ConfirmCarriedRequest) => workspaceService.confirmCarried(id, body),
    onSuccess: async (res) => {
      patchView((w) => ({ ...w, carried: res.carried }));
      await refreshSteps();
    },
  });
  const step = useMutation({ mutationFn: (body: TransitionRequest) => submissionService.transition(id, body), onSuccess: reload });
  const undo = useMutation({ mutationFn: (body: UndoRequest) => workspaceService.undo(id, body), onSuccess: reload });
  const resolveFlag = useMutation({
    mutationFn: ({ flagId, body }: { flagId: string; body: ResolveFlagRequest }) => workspaceService.resolveFlag(id, flagId, body),
    onSuccess: async (res) => {
      patchView((w) => ({ ...w, routing: res.routing, misrouteFlags: w.misrouteFlags.map((f) => (f.id === res.flag.id ? res.flag : f)) }));
      await refreshRouting();
    },
  });
  /** The coordinator dismisses a check the requester kept: the page follows the server's version and its list of the ones still open. */
  const dismissKeptCheck = useMutation({
    mutationFn: (questionId: string) => workspaceService.dismissKeptCheck(id, questionId),
    onSuccess: (res) =>
      patchView((w) => {
        const { keptChecks: _old, ...rest } = w;
        void _old;
        return { ...rest, ...(res.keptChecks.length > 0 ? { keptChecks: res.keptChecks } : {}) };
      }),
  });
  const decideRouting = useMutation({
    mutationFn: ({ domain, body }: { domain: string; body: RoutingDecideRequest }) => routingService.decide(id, domain, body),
    onSuccess: async (res) => {
      patchView((w) => ({ ...w, routing: res.routing }));
      await refreshRouting();
    },
  });
  const addRouting = useMutation({
    mutationFn: (body: RoutingAddRequest) => routingService.add(id, body),
    onSuccess: async (res) => {
      patchView((w) => ({ ...w, routing: res.routing }));
      await refreshRouting();
    },
  });
  const clearRouting = useMutation({
    mutationFn: ({ domain, body }: { domain: string; body: RoutingClearRequest }) => routingService.clear(id, domain, body),
    onSuccess: async (res) => {
      patchView((w) => ({ ...w, routing: res.routing }));
      await refreshRouting();
    },
  });
  const confirmRouting = useMutation({
    mutationFn: (expectedVersion: number) => routingService.confirm(id, { expectedVersion }),
    onSuccess: async (res) => {
      patchView((w) => ({ ...w, routing: res.routing }));
      await refreshRouting();
    },
  });
  /** Staff answers saved with `commit: true` publish them to the submitter (D-41). */
  const commitAnswers = useMutation({
    mutationFn: (body: Parameters<typeof submissionService.saveAnswers>[1]) => submissionService.saveAnswers(id, body),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: WORKSPACE_VIEW_KEY(id) }), refreshSteps()]);
    },
  });
  return { assignToMe, confirmCarried, step, undo, resolveFlag, dismissKeptCheck, decideRouting, addRouting, clearRouting, confirmRouting, commitAnswers, reload, patchView };
}
