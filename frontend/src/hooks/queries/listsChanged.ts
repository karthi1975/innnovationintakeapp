/**
 * Something a person did on a request (a step, a sign-off, an assignment, an answer or a file that makes a sign-off out of date) may move
 * it in the lists: the coordinator's work queue, the stage lists, a domain's queue with its "Finished" fold, and Home's part of them.
 * The lists are marked out of date; a list on screen reads again now, and one that is not on screen reads again when it is opened
 * (the two queues also read again on every return). Nothing here is applied to a list: what a reader sees changes only when they return.
 */
import type { Query, QueryClient } from '@tanstack/react-query';

export function listsChanged(qc: QueryClient): Promise<void> {
  return Promise.all([qc.invalidateQueries({ queryKey: ['queue'] }), qc.invalidateQueries({ queryKey: ['domainQueue'] })]).then(() => undefined);
}

/** "Only mine": the work list (`WORK_KEY`) and the stage pages (`PAGE_KEY`) of what is assigned to this person. */
const isMine = ({ queryKey: k }: Query): boolean => k[0] === 'queue' && ((k[2] === 'work' && k[3] === true) || (k[2] === 'page' && k[4] === true));

/**
 * Who has a request changed by this person's own hand (assigned, taken over, put back): "Only mine" gains or loses a row, so a copy kept from
 * earlier is wrong. One not on screen is forgotten, so opening it reads it anew and never shows the old rows first; one on screen reads again.
 */
export function mineChanged(qc: QueryClient): void {
  qc.removeQueries({ predicate: isMine, type: 'inactive' });
  void qc.invalidateQueries({ predicate: isMine });
}
