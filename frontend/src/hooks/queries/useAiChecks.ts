/**
 * The AI layer of "check before Send" (C2, ARCH-ai-assistance 2.2). The page shows the word checks at once; this hook asks for one AI
 * read of the saved description (a prefill job that only raises checks), polls it, and hands back the checks it found. Send is never
 * held by it: a run that is slow or has failed leaves `running` or `failed` set and nothing else; a late check simply appears.
 * A client without `requestChecks` / `listChecks`, or a request type that does not ask for AI checks, gives `enabled: false`.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AiCheckItem } from '@intake/shared/engine/checks/index';
import { useCallback, useContext, useRef, useState } from 'react';
import { AiPollContext, AI_SUGGESTIONS_QUERY_KEY, useAiJob, useAiPrefillClient } from './useAiPrefill.ts';

/** A description is read at most this many times while it stays the same (the save may lag one read behind the screen). */
const MAX_READS_PER_DESCRIPTION = 2;

export interface AiChecksState {
  /** The request type asks for AI checks and the client can run them. */
  enabled: boolean;
  items: readonly AiCheckItem[];
  /** A read is under way: the page says a second check is running. */
  running: boolean;
  /** The last read failed or could not start: the page says the word checks still ran. */
  failed: boolean;
  /** Asks for a read of the description with this hash, unless it has been read already (or twice). Safe to call on every render. */
  ensure: (hash: string) => void;
}

export function useAiChecks(submissionId: string, active: boolean): AiChecksState {
  const client = useAiPrefillClient();
  const pollMs = useContext(AiPollContext);
  const qc = useQueryClient();
  const supported = client.listChecks !== undefined && client.requestChecks !== undefined;
  const key = [...AI_SUGGESTIONS_QUERY_KEY(submissionId), 'checks'] as const;
  const list = useQuery({ queryKey: key, queryFn: () => client.listChecks!({ submissionId }), enabled: supported && active && submissionId !== '', staleTime: 10_000 });
  const [jobId, setJobId] = useState<string | undefined>();
  const [starting, setStarting] = useState(false);
  const [failedStart, setFailedStart] = useState(false);
  const reads = useRef(new Map<string, number>());
  const inFlight = useRef<string | undefined>(undefined);
  /** A failed read is not repeated for the same description. */
  const giveUp = (): void => {
    if (inFlight.current !== undefined) reads.current.set(inFlight.current, MAX_READS_PER_DESCRIPTION);
  };
  const job = useAiJob(submissionId, jobId);
  const state = job.data?.state;
  const enabled = supported && list.data?.enabled === true;
  const items = list.data?.items ?? [];

  const ensure = useCallback(
    (hash: string) => {
      if (state === 'failed') giveUp();
      if (!enabled || starting || (jobId !== undefined && state !== 'done' && state !== 'failed')) return;
      if (items.some((i) => i.descriptionHash === hash)) return;
      const done = reads.current.get(hash) ?? 0;
      if (done >= MAX_READS_PER_DESCRIPTION) return;
      reads.current.set(hash, done + 1);
      inFlight.current = hash;
      setStarting(true);
      setFailedStart(false);
      client.requestChecks!({ submissionId }).then(
        (res) => {
          setStarting(false);
          if (res === 'running') {
            // One is already under way (another tab, or a reload): look again shortly.
            setTimeout(() => void qc.invalidateQueries({ queryKey: key }), pollMs);
            return;
          }
          setJobId(res.jobId);
        },
        () => {
          giveUp();
          setStarting(false);
          setFailedStart(true);
        },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, starting, jobId, state, items, client, submissionId, pollMs],
  );

  return {
    enabled,
    items,
    running: starting || (jobId !== undefined && state !== 'done' && state !== 'failed'),
    failed: failedStart || (jobId !== undefined && state === 'failed'),
    ensure,
  };
}
