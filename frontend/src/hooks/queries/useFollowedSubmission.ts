/**
 * One request, read again by itself for a short time after it was sent: the AI may add an IT domain some seconds later (its work ends within
 * about a minute). It is bounded by a number of reads, not by the clock, so the time a page is hidden or offline does not use it up: React
 * Query does not start an interval read while the page is hidden, and holds one while the connection is gone.
 */
import type { SubmissionResponse } from '@intake/shared/api/submissions';
import { useQueryClient, type Query } from '@tanstack/react-query';
import { createContext, useContext, useState } from 'react';
import { SUBMISSION_QUERY_KEY, useSubmission } from './useSubmissions.ts';

/** How often it is read again, and how many times at most: 75 seconds in all. A test shortens it. */
export const FollowContext = createContext({ everyMs: 5_000, reads: 15 });

const readsOf = (s: { dataUpdateCount: number; errorUpdateCount: number } | undefined): number => (s ? s.dataUpdateCount + s.errorUpdateCount : 0);
/** Where an IT domain can still be added by itself. */
const STAGES = ['triage', 'domainReview'];

export function useFollowedSubmission(id: string, follow: boolean) {
  const { everyMs, reads } = useContext(FollowContext);
  const qc = useQueryClient();
  const [before] = useState(() => readsOf(qc.getQueryState(SUBMISSION_QUERY_KEY(id))));
  const every = (q: Query<SubmissionResponse>): number | false => {
    const res = q.state.data;
    if (!follow || res?.audience !== 'submitter' || !STAGES.includes(res.view.stage.id)) return false;
    // The first read is the one that opened the page.
    return readsOf(q.state) - before <= reads ? everyMs : false;
  };
  return useSubmission(id, every);
}
