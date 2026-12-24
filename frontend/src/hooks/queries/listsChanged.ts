/**
 * Something a person did on a request (a step, a sign-off, an assignment, an answer or a file that makes a sign-off out of date) may move
 * it in the lists: the coordinator's work queue, the stage lists, a domain's queue with its "Finished" fold, and Home's part of them.
 * The lists are marked out of date; a list on screen reads again now, and one that is not on screen reads again when it is opened
 * (the two queues also read again on every return). Nothing here is applied to a list: what a reader sees changes only when they return.
 */
import type { QueryClient } from '@tanstack/react-query';

export function listsChanged(qc: QueryClient): Promise<void> {
  return Promise.all([qc.invalidateQueries({ queryKey: ['queue'] }), qc.invalidateQueries({ queryKey: ['domainQueue'] })]).then(() => undefined);
}
