/**
 * answerLost: one judgement, shared by every step (the coordinator's page, the dialogs, the governance page), of whether a step that failed
 * may nevertheless have been taken. When the browser got no answer at all, or the server answered with a fault (5xx, a gateway timeout), the
 * result is unknown: the page must not say "It was not done." A refusal from our server (4xx, with a reason) is definite.
 * A plain error thrown before anything was sent (not an HTTP failure) is not a lost answer.
 */
import { onlineManager, type QueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useState } from 'react';
import { toApiFailure } from '../../services/submissionService.ts';

export function isAnswerLost(error: unknown): boolean {
  const f = toApiFailure(error);
  return f.network || (f.status !== undefined && f.status >= 500);
}

/** What a panel says, beside "We could not tell whether it was …", when its own write lost the answer and has no Reload of its own. */
export const LOST_TEXT = 'The connection was lost or the server did not answer clearly, so it may have been done. Reload the page to see what happened.';

/** Whether a panel's problem line is the "could not tell" one (it carries `LOST_TEXT`). */
export const isLostText = (problem: string | null): boolean => problem !== null && problem.includes(LOST_TEXT);

/** A refusal our server gave (4xx): the step was definitely not taken. */
export function isDefiniteRefusal(error: unknown): boolean {
  const status = toApiFailure(error).status;
  return status !== undefined && status >= 400 && status < 500;
}

/**
 * Reads again, for real: the doubt after a lost answer may end only when a read that STARTED after the press has succeeded. TanStack's own
 * `refetchQueries` resolves at once for a query that is paused (the browser is offline), so it proves nothing: here an offline browser, a query that
 * stayed paused, a read that failed, or data not newer than the start of this read is a failure.
 *
 * `keys` names the queries the page cannot be trusted without (each must be read). Without keys every query on screen is read, but only those
 * that had data before must succeed: an unrelated panel that never worked cannot trap the person in doubt.
 * Returns the time of the oldest fresh data among the queries that had to be read.
 */
export async function readFresh(qc: QueryClient, keys?: readonly (readonly unknown[])[]): Promise<number> {
  if (!onlineManager.isOnline()) throw new Error('offline');
  const startedAt = Date.now();
  const cache = qc.getQueryCache();
  const queries = keys === undefined ? cache.findAll({ type: 'active' }) : keys.flatMap((queryKey) => cache.findAll({ queryKey }));
  const needed = keys === undefined ? queries.filter((q) => q.state.dataUpdatedAt > 0) : queries;
  if (keys !== undefined && needed.length === 0) throw new Error('nothing to read');
  await Promise.all(queries.map((q) => qc.refetchQueries({ queryKey: q.queryKey, exact: true }).catch(() => undefined)));
  for (const q of needed) if (q.state.fetchStatus === 'paused' || q.state.status === 'error' || q.state.dataUpdatedAt < startedAt) throw new Error('not read');
  return Math.min(...needed.map((q) => q.state.dataUpdatedAt));
}

/** Reads the page's data again; resolves when it is done and drawn, rejects when it cannot be read. */
export type ReadAgain = () => Promise<void>;
export const ReadAgainContext = createContext<ReadAgain | null>(null);

export type ReadState = 'idle' | 'reading' | 'failed';

/**
 * The Reload that settles a lost answer: it reads again, and only when that has succeeded (and been drawn) is the doubt over. With no page to
 * read (a component on its own) there is nothing to read, and the doubt is over at once.
 */
export function useReadAgain(): { state: ReadState; run: () => Promise<boolean> } {
  const read = useContext(ReadAgainContext);
  const [state, setState] = useState<ReadState>('idle');
  const run = useCallback(async (): Promise<boolean> => {
    setState('reading');
    try {
      await read?.();
      setState('idle');
      return true;
    } catch {
      setState('failed');
      return false;
    }
  }, [read]);
  return { state, run };
}
