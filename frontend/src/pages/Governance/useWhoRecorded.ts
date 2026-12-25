/** Who recorded the decision and when, from the staff history (the newest "record decision" step). Nothing is guessed when the history does not say. */
import type { HistoryEvent } from '@intake/shared/ports/models';
import { useQuery } from '@tanstack/react-query';
import { HISTORY_PAGE_SIZE, SUBMISSION_HISTORY_QUERY_KEY } from '../../hooks/queries/useSubmissions.ts';
import { submissionService } from '../../services/submissionService.ts';

/** The history is oldest first, a page at a time: read on until it ends, at most this many pages. */
const MAX_PAGES = 10;

export interface Recorded {
  oid: string;
  name: string;
  at: string;
}

async function newestRecording(id: string): Promise<Recorded | null> {
  let cursor: string | undefined;
  let found: HistoryEvent | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await submissionService.history(id, {
      limit: HISTORY_PAGE_SIZE,
      cursor,
    });
    if (res.audience !== 'staff') return null;
    for (const e of res.items) if (e.action === 'recordDecision') found = e;
    if (res.cursor === undefined) return found ? { oid: found.actor.oid, name: found.actor.name, at: found.at } : null;
    cursor = res.cursor;
  }
  return null;
}

/** Who recorded, and whether that is known yet: loading (not read yet), known, or unknown (the read failed or the history does not say). */
export type Recorder = { state: 'loading' | 'unknown' } | { state: 'known'; who: Recorded };

export function useRecorder(id: string, enabled: boolean): Recorder {
  const found = useQuery({
    queryKey: [...SUBMISSION_HISTORY_QUERY_KEY(id), 'recorded-by'] as const,
    queryFn: () => newestRecording(id),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  if (enabled && (found.isPending || found.isFetching)) return { state: 'loading' };
  if (found.data && found.data.oid !== '') return { state: 'known', who: found.data };
  return { state: 'unknown' };
}

export function useWhoRecorded(id: string, enabled: boolean): Recorded | null {
  const r = useRecorder(id, enabled);
  return r.state === 'known' ? r.who : null;
}
