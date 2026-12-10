/**
 * AI mode's data hooks. They talk to the `AiPrefillClient` in context (never to Axios): the running app
 * provides `notYetAvailableAiClient`, a test provides a double.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import {
  aiFailureCause,
  httpAiPrefillClient,
  type AiBatchDecision,
  type AiBatchResult,
  type AiDecideInput,
  type AiJobStatus,
  type AiPrefillClient,
  type AiSuggestion,
} from '../../services/aiService.ts';

export const AiPrefillClientContext = createContext<AiPrefillClient>(httpAiPrefillClient);
export const useAiPrefillClient = (): AiPrefillClient => useContext(AiPrefillClientContext);

/** How often a running job is asked about. A test provides a short one. */
export const AiPollContext = createContext(1500);

export const AI_SUGGESTIONS_QUERY_KEY = (submissionId: string) => ['ai', 'suggestions', submissionId] as const;
export const AI_JOB_QUERY_KEY = (submissionId: string, jobId: string) => ['ai', 'job', submissionId, jobId] as const;

/** The suggestions waiting for the person's decision, and the ones they decided. */
export function useAiSuggestions(submissionId: string | undefined) {
  const client = useAiPrefillClient();
  return useQuery<AiSuggestion[]>({
    queryKey: AI_SUGGESTIONS_QUERY_KEY(submissionId ?? ''),
    queryFn: () => client.listSuggestions({ submissionId: submissionId ?? '' }),
    enabled: submissionId !== undefined && submissionId !== '',
    staleTime: 10_000,
  });
}

/** Asks for suggestions. A rejection carries the cause in words (`aiFailureCause`). */
export function useRequestPrefill(submissionId: string) {
  const client = useAiPrefillClient();
  return useMutation({ mutationFn: (narrative: string) => client.requestPrefill({ submissionId, narrative }) });
}

/** Polls a job until it is done or failed. */
export function useAiJob(submissionId: string, jobId: string | undefined) {
  const client = useAiPrefillClient();
  const pollMs = useContext(AiPollContext);
  const qc = useQueryClient();
  return useQuery<AiJobStatus>({
    queryKey: AI_JOB_QUERY_KEY(submissionId, jobId ?? ''),
    queryFn: async () => {
      try {
        const status = await client.getJobStatus({ submissionId, jobId: jobId ?? '' });
        if (status.state === 'done') await qc.invalidateQueries({ queryKey: AI_SUGGESTIONS_QUERY_KEY(submissionId) });
        return status;
      } catch (error) {
        return { state: 'failed', cause: aiFailureCause(error) };
      }
    },
    enabled: jobId !== undefined,
    refetchInterval: (q) => (q.state.data?.state === 'working' || q.state.data === undefined ? pollMs : false),
    gcTime: 0,
  });
}

export function useDecideSuggestion(submissionId: string) {
  const client = useAiPrefillClient();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<AiDecideInput, 'submissionId'>) => client.decide({ submissionId, ...input }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: AI_SUGGESTIONS_QUERY_KEY(submissionId) });
    },
  });
}

/** "Accept all": decides many suggestions in one step. */
export function useDecideSuggestions(submissionId: string) {
  const client = useAiPrefillClient();
  const qc = useQueryClient();
  return useMutation<AiBatchResult, unknown, { expectedVersion: number; decisions: AiBatchDecision[] }>({
    mutationFn: (input) => client.decideMany({ submissionId, ...input }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: AI_SUGGESTIONS_QUERY_KEY(submissionId) });
    },
  });
}
