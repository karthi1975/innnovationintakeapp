/**
 * What a page shows when it reads several things and one of them fails, decided once for every page that holds typed text
 * (Tolerance, Learned helplessness): a failure on the first load, with nothing to show, is the full error; a failure of a re-read
 * of a page already on screen keeps the page (same element, so nothing typed is lost) under a notice with "Try again"; and a server
 * that says the person has no access, or that the request is gone (403, 404), removes the page whatever was read before.
 */
import { toApiFailure } from '../../services/submissionService.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';

/** The part of a query result this needs (every TanStack query has it). */
export interface ReadResult {
  isError: boolean;
  error: unknown;
  data: unknown;
  isPending: boolean;
  refetch: () => unknown;
}

export interface Read {
  /** Said in "We could not load <what>". */
  what: string;
  query: ReadResult;
}

export type ReadsState =
  /** Access refused or the request is gone: show the "not available" / "not found" page, never the loaded one. */
  | { state: 'gone'; status: 403 | 404; read: Read }
  /** A read failed and there is nothing to show yet. */
  | { state: 'failed'; read: Read }
  | { state: 'loading' }
  /** Show the page. `failed` is set when a re-read of what is already shown failed: show the notice with it. */
  | { state: 'ready'; failed: Read[] };

export function judgeReads(reads: readonly Read[]): ReadsState {
  for (const r of reads) {
    if (!r.query.isError) continue;
    const status = toApiFailure(r.query.error).status;
    if (status === 403 || status === 404) return { state: 'gone', status, read: r };
  }
  const first = reads.find((r) => r.query.isError && r.query.data === undefined);
  if (first) return { state: 'failed', read: first };
  if (reads.some((r) => r.query.isPending && r.query.data === undefined)) return { state: 'loading' };
  return { state: 'ready', failed: reads.filter((r) => r.query.isError) };
}

/** The notice above a page whose re-read failed. Renders nothing when none did, so the page below keeps its place. */
export function ReReadNotice({ failed }: { failed: readonly Read[] }) {
  if (failed.length === 0) return null;
  return (
    <div role="alert">
      <AppMessageBar intent="warning" title="We could not refresh this page.">
        What you see may be out of date. Your typing is kept.{' '}
        <AppButton
          variant="secondary"
          onClick={() => {
            for (const r of failed) void r.query.refetch();
          }}
        >
          Try again
        </AppButton>
      </AppMessageBar>
    </div>
  );
}
