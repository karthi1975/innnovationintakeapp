// A door save by this person can move the review by one (when it took an unassigned review). The page reads the reviews again after it, and that
// read also holds anything a colleague changed meanwhile, so its version is not taken as it is: the move is noted with what the review looked like
// before and after, and `useSeenVersion` follows it only when it was exactly the take-over (not mine -> mine, one further, from the version seen).
import type { QueryClient } from '@tanstack/react-query';
import { recordOwnMove, reviewScope } from '../stepRecord.ts';

type Shown = { version: number; mine: boolean };
type ReviewShown = { version?: number; assignedToMe?: boolean };
const shownOf = (r: ReviewShown | undefined): Shown | undefined => (r?.version === undefined ? undefined : { version: r.version, mine: r.assignedToMe === true });

/** The reviews of one request as the page shows them now, by domain: taken before the write's re-read. */
export function snapshotReviews(qc: QueryClient, id: string): Map<string, Shown> {
  const out = new Map<string, Shown>();
  for (const [key, review] of qc.getQueriesData<ReviewShown>({ queryKey: ['review', id] })) {
    const shown = shownOf(review);
    if (typeof key[2] === 'string' && shown) out.set(key[2], shown);
  }
  return out;
}

/** After a door write and the re-read it caused: note, for each review, what the review did. A failed re-read leaves the old version (nothing noted that moved). */
export function noteDoorWrite(qc: QueryClient, id: string, before: ReadonlyMap<string, Shown>): void {
  for (const [domain, prev] of before) {
    const next = shownOf(qc.getQueryData<ReviewShown>(['review', id, domain]));
    if (next) recordOwnMove(id, { kind: 'door', prev, next }, reviewScope(domain));
  }
}
