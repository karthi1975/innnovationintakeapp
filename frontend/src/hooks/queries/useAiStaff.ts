/**
 * Data hooks for the staff AI tasks (T23): the draft score, the committee summary and the follow-up questions,
 * plus `useDraftJob`, which asks for a draft and waits for it. A write answers with the thing as it now stands,
 * and that is put straight into the page; the request's and the review's versions move, so the pages that hold
 * them are read again.
 */
import { recordOwnMove, reviewScope } from '../stepRecord.ts';
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useContext, useState } from 'react';
import { readJobStatus, type AiJobStatus } from '../../services/aiService.ts';
import { aiStaffService, staffAiFailure, staffJobCause, type DraftTask } from '../../services/aiStaffService.ts';
import { AiPollContext } from './useAiPrefill.ts';

export const SCORE_KEY = (id: string, domain: string) => ['ai', 'score', id, domain] as const;
export const SUMMARY_KEY = (id: string) => ['ai', 'summary', id] as const;
export const FOLLOW_UPS_KEY = (id: string) => ['ai', 'followUps', id] as const;

const READ = { staleTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: false } as const;

export function useDomainScore(id: string, domain: string, enabled = true) {
  return useQuery({ queryKey: SCORE_KEY(id, domain), queryFn: () => aiStaffService.getScore(id, domain), enabled: enabled && id !== '' && domain !== '', ...READ });
}
export function useCommitteeSummary(id: string, enabled = true) {
  return useQuery({ queryKey: SUMMARY_KEY(id), queryFn: () => aiStaffService.getSummary(id), enabled: enabled && id !== '', ...READ });
}
export function useFollowUps(id: string, enabled = true) {
  return useQuery({ queryKey: FOLLOW_UPS_KEY(id), queryFn: () => aiStaffService.listFollowUps(id), enabled: enabled && id !== '', ...READ });
}

/** The decision writes. Each carries the version the page read; the review or request versions moved, so those pages are read again. */
export function useScoreDecision(id: string, domain: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof aiStaffService.decideScore>[2]) => aiStaffService.decideScore(id, domain, body),
    onSuccess: async (res, body) => {
      // Accept and edit write the review (one further); a reject writes nothing and answers with the review as it is (backend review/score.ts).
      if (body.decision !== 'reject') recordOwnMove(id, { kind: 'exact', version: res.version, sent: body.expectedVersion }, reviewScope(domain));
      qc.setQueryData(SCORE_KEY(id, domain), res);
      await qc.invalidateQueries({ queryKey: ['review', id, domain] });
    },
    onError: () => qc.invalidateQueries({ queryKey: SCORE_KEY(id, domain) }),
  });
}
export function useSummaryDecision(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof aiStaffService.decideSummary>[1]) => aiStaffService.decideSummary(id, body),
    onSuccess: async (res, body) => {
      // Accept and edit raise the REQUEST by one (backend review/summary.ts:107); a reject writes nothing.
      if (body.decision !== 'reject') recordOwnMove(id, { kind: 'exact', version: res.version, sent: body.expectedVersion });
      qc.setQueryData(SUMMARY_KEY(id), res);
      await qc.invalidateQueries({ queryKey: ['workspace'] });
    },
    onError: () => qc.invalidateQueries({ queryKey: SUMMARY_KEY(id) }),
  });
}
export function useFollowUpActions(id: string) {
  const qc = useQueryClient();
  const done = async (res: Awaited<ReturnType<typeof aiStaffService.listFollowUps>>): Promise<void> => {
    qc.setQueryData(FOLLOW_UPS_KEY(id), res);
    await qc.invalidateQueries({ queryKey: ['workspace'] });
  };
  const failed = () => qc.invalidateQueries({ queryKey: FOLLOW_UPS_KEY(id) });
  const decide = useMutation({
    mutationFn: ({ suggestionId, body }: { suggestionId: string; body: Parameters<typeof aiStaffService.decideFollowUp>[2] }) => aiStaffService.decideFollowUp(id, suggestionId, body),
    onSuccess: done,
    onError: failed,
  });
  const edit = useMutation({
    mutationFn: ({ followUpId, body }: { followUpId: string; body: Parameters<typeof aiStaffService.editFollowUp>[2] }) => aiStaffService.editFollowUp(id, followUpId, body),
    onSuccess: done,
    onError: failed,
  });
  const withdraw = useMutation({
    mutationFn: ({ followUpId, body }: { followUpId: string; body: Parameters<typeof aiStaffService.withdrawFollowUp>[2] }) => aiStaffService.withdrawFollowUp(id, followUpId, body),
    onSuccess: done,
    onError: failed,
  });
  return { decide, edit, withdraw, reread: failed };
}

export type DraftJobState = { kind: 'idle' } | { kind: 'working' } | { kind: 'empty' } | { kind: 'failed'; cause: string };

/**
 * Asks for a draft and waits for it. While it runs the state is `working`; when it ends the `refresh` queries are read
 * again, so the draft appears where the page already shows the thing. A job that succeeds but keeps nothing (every suggestion dropped by the quote check) ends as `empty`. A job that fails, or a server that cannot be
 * reached, ends as `failed` with the cause in words; `start` again is the retry. Nothing on the page is cleared.
 */
export function useDraftJob(submissionId: string, task: DraftTask, refresh: QueryKey) {
  const qc = useQueryClient();
  const pollMs = useContext(AiPollContext);
  const [jobId, setJobId] = useState<string | undefined>(undefined);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const start = useMutation({
    mutationFn: () => aiStaffService.requestDraft(submissionId, task),
    onMutate: () => setFailure(undefined),
    onSuccess: (res) => setJobId(res.jobId),
    onError: (error) => setFailure(staffAiFailure(error)),
  });
  const job = useQuery<AiJobStatus>({
    queryKey: ['ai', 'draftJob', submissionId, jobId ?? ''],
    queryFn: async () => {
      try {
        const ended = await readJobStatus(submissionId, jobId ?? '');
        // The draft is ready: read the thing it was drafted for, so the draft appears where the page already shows it.
        if (ended.state === 'done') await qc.invalidateQueries({ queryKey: refresh });
        return ended;
      } catch (error) {
        return { state: 'failed', cause: staffAiFailure(error) };
      }
    },
    enabled: jobId !== undefined,
    refetchInterval: (q) => (q.state.data === undefined || q.state.data.state === 'working' ? pollMs : false),
    gcTime: 0,
  });
  const status = job.data;
  const cause = status?.state === 'failed' ? (status.cause.endsWith('Nothing was lost.') ? status.cause : staffJobCause(status.cause)) : undefined;
  const state: DraftJobState = start.isPending
    ? { kind: 'working' }
    : failure !== undefined
      ? { kind: 'failed', cause: failure }
      : cause !== undefined
        ? { kind: 'failed', cause }
        : jobId !== undefined && status?.state !== 'done'
          ? { kind: 'working' }
          : status?.state === 'done' && status.kept === 0
            ? { kind: 'empty' }
            : { kind: 'idle' };
  return { state, start: () => start.mutate() };
}
