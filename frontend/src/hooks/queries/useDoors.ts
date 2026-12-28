/** IT domain work: the overview of a request's door requirements and the writes that change it (page -> hook -> service). */
import type { DecideDoorSuggestionRequest } from '@intake/shared/api/ai';
import type {
  DoorsOverview,
  IssueDocumentRequest,
  RecordElsewhereRequest,
  SaveDoorAnswersRequest,
  UpdateExternalFormRequest,
  WaiveRequirementRequest,
} from '@intake/shared/api/doors';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listsChanged } from './listsChanged.ts';
import { doorService } from '../../services/doorService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { noteDoorWrite, snapshotReviews } from './ownReads.ts';
import { WORKSPACE_SUBMISSION_KEY, WORKSPACE_VIEW_KEY } from './useWorkspace.ts';

/** One question's revision, to be stored with that question's own value (a revision never goes in without its value). */
const pick = (revs: Readonly<Record<string, number>>, id: string): Record<string, number> => (revs[id] === undefined ? {} : { [id]: revs[id] });

export const DOORS_QUERY_KEY = (id: string) => ['doors', id] as const;
export const DOOR_SNAPSHOTS_QUERY_KEY = (id: string, rid: string) => ['doors', id, 'snapshots', rid] as const;
export const DOOR_DRAFTS_QUERY_KEY = (id: string) => ['doors', id, 'drafts'] as const;

/**
 * The request's IT domain work. A request whose type has no door requirements answers with an empty list; a person
 * who may not read it is refused. Either way the screens show nothing, so a failure is not retried and not shown.
 */
export function useDoorsOverview(id: string | undefined) {
  return useQuery<DoorsOverview>({
    queryKey: DOORS_QUERY_KEY(id ?? ''),
    queryFn: () => doorService.overview(id ?? ''),
    enabled: id !== undefined && id !== '',
    retry: false,
    staleTime: 10_000,
  });
}

export function useDoorActions(id: string) {
  const qc = useQueryClient();
  /**
   * After any door write: the door list, every domain's review of this request (its sign-off blockers and requirement
   * states) and the request's workspace (the analyst's and governance's "not yet" lists) are read again.
   */
  const refreshAfter = async (before: ReturnType<typeof snapshotReviews>): Promise<void> => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: DOORS_QUERY_KEY(id) }),
      qc.invalidateQueries({ queryKey: ['review', id] }),
      qc.invalidateQueries({ queryKey: WORKSPACE_SUBMISSION_KEY(id) }),
      qc.invalidateQueries({ queryKey: WORKSPACE_VIEW_KEY(id) }),
      // A door's answers are part of what a sign-off covers: a change can make one out of date, and so move the request in the queues.
      listsChanged(qc),
    ]);
    noteDoorWrite(qc, id, before);
  };
  const refresh = (): Promise<void> => refreshAfter(snapshotReviews(qc, id));
  /**
   * A write that finds the requirement changed by someone else (409) reads the overview again, so the screen shows what is
   * there now and "try again" sends the version that is there now.
   */
  const rereadOnConflict = async (error: unknown): Promise<void> => {
    if (toApiFailure(error).code === 'CONFLICT') await qc.invalidateQueries({ queryKey: DOORS_QUERY_KEY(id) });
  };
  return {
    refresh,
    /** Reads the overview again now and returns it (after a conflict). */
    reload: (): Promise<DoorsOverview> =>
      qc.fetchQuery({
        queryKey: DOORS_QUERY_KEY(id),
        queryFn: () => doorService.overview(id),
        staleTime: 0,
      }),
    /** Saves answers. What the caller typed and has not saved stays; the rest is read again, so a requirement marked answered shows its new state. */
    saveAnswers: useMutation({
      // The reviews are looked at BEFORE the write is sent: a read that lands while it is on its way must not decide whether the save took the review.
      onMutate: () => snapshotReviews(qc, id),
      mutationFn: (body: SaveDoorAnswersRequest) => doorService.saveAnswers(id, body),
      onSuccess: (_res, _body, before) => refreshAfter(before ?? snapshotReviews(qc, id)),
    }),
    updateExternalForm: useMutation({
      mutationFn: (v: { rid: string; body: UpdateExternalFormRequest }) => doorService.updateExternalForm(id, v.rid, v.body),
      onSuccess: refresh,
      onError: rereadOnConflict,
    }),
    waive: useMutation({
      mutationFn: (v: { rid: string; body: WaiveRequirementRequest }) => doorService.waive(id, v.rid, v.body),
      onSuccess: refresh,
      onError: rereadOnConflict,
    }),
    unwaive: useMutation({
      mutationFn: (v: { rid: string; body: WaiveRequirementRequest }) => doorService.unwaive(id, v.rid, v.body),
      onSuccess: refresh,
      onError: rereadOnConflict,
    }),
    recordElsewhere: useMutation({
      mutationFn: (v: { rid: string; body: RecordElsewhereRequest }) => doorService.recordElsewhere(id, v.rid, v.body),
      onSuccess: refresh,
      onError: rereadOnConflict,
    }),
    issue: useMutation({
      mutationFn: (v: { rid: string; body: IssueDocumentRequest }) => doorService.issue(id, v.rid, v.body),
      onSuccess: async (_res, v) => {
        await qc.invalidateQueries({
          queryKey: DOOR_SNAPSHOTS_QUERY_KEY(id, v.rid),
        });
        await refresh();
      },
      // Someone issued a version meanwhile: read the issued versions again, so the next try names (and sends) the one that is there now.
      onError: async (error, v) => {
        if (toApiFailure(error).code === 'CONFLICT') {
          await Promise.all([qc.invalidateQueries({ queryKey: DOOR_SNAPSHOTS_QUERY_KEY(id, v.rid) }), qc.invalidateQueries({ queryKey: DOORS_QUERY_KEY(id) })]);
        }
      },
    }),
    requestAiDraft: useMutation({
      mutationFn: (rid: string) => doorService.requestAiDraft(id, rid),
    }),
    decideSuggestion: useMutation({
      mutationFn: (v: { rid: string; sid: string; body: DecideDoorSuggestionRequest }) => doorService.decideSuggestion(id, v.rid, v.sid, v.body),
      onSuccess: async (res, v) => {
        // The server wrote the accepted value itself: show it with its new revision now, so the screen never goes back to the old answer.
        if (v.body.decision !== 'reject') {
          const value = v.body.editedValue ?? res.suggestion.proposedValue;
          qc.setQueryData<DoorsOverview>(DOORS_QUERY_KEY(id), (o) =>
            o ? { ...o, answers: { ...o.answers, [res.suggestion.questionId]: value }, answerRevs: { ...o.answerRevs, ...pick(res.answerRevs, res.suggestion.questionId) } } : o,
          );
        }
        await qc.invalidateQueries({ queryKey: DOOR_DRAFTS_QUERY_KEY(id) });
      },
      onError: rereadOnConflict,
    }),
  };
}

/** The issued versions of one produced document, newest first. */
export function useDoorSnapshots(id: string, rid: string, enabled: boolean) {
  return useQuery({
    queryKey: DOOR_SNAPSHOTS_QUERY_KEY(id, rid),
    queryFn: () => doorService.snapshots(id, rid),
    enabled,
    retry: false,
  });
}

/** One issued version with its content. */
export function useDoorSnapshot(id: string, rid: string, seq: number | undefined) {
  return useQuery({
    queryKey: [...DOOR_SNAPSHOTS_QUERY_KEY(id, rid), seq ?? 0] as const,
    queryFn: () => doorService.snapshot(id, rid, seq ?? 0),
    enabled: seq !== undefined,
    retry: false,
  });
}

/** The AI draft suggestions of the request's door questions. */
export function useDoorDrafts(id: string, enabled: boolean) {
  return useQuery({
    queryKey: DOOR_DRAFTS_QUERY_KEY(id),
    queryFn: () => doorService.draftSuggestions(id),
    enabled,
    retry: false,
    staleTime: 5_000,
  });
}

/** Polls a draft job until it is done or failed. */
export function useDoorJob(id: string, jobId: string | undefined, pollMs = 1500) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['doors', id, 'job', jobId ?? ''] as const,
    queryFn: async () => {
      const job = await doorService.job(id, jobId ?? '');
      if (job.status === 'succeeded') await qc.invalidateQueries({ queryKey: DOOR_DRAFTS_QUERY_KEY(id) });
      return job;
    },
    enabled: jobId !== undefined,
    refetchInterval: (q) => (q.state.data === undefined || q.state.data.status === 'queued' || q.state.data.status === 'running' ? pollMs : false),
    retry: false,
    gcTime: 0,
  });
}
