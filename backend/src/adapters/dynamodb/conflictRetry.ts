// Two people acting at once: AWS refuses a write while another transaction holds one of its items (`TransactionConflict`). The refusal
// says nothing about the conditions of the write, and it always means that nothing was written, so the same write is tried again after a
// short wait. DynamoDB Local never gives this answer. A lost reply is not handled here: the SDK repeats that call with the same request
// token, and the database then answers for the first call instead of writing twice. Each try here is a new call with a new token.
import { TransactionCanceledException, TransactionConflictException } from '@aws-sdk/client-dynamodb';
import { ConflictError } from '@intake/shared/ports/errors';
import { TransactionCancelledError, type CancelReason } from '../table/ItemTable.ts';

export interface RetryTiming {
  sleep(ms: number): Promise<void>;
  /** 0 up to 1, like `Math.random`. */
  random(): number;
}

export const REAL_TIMING: RetryTiming = { sleep: (ms) => new Promise((done) => setTimeout(done, ms)), random: Math.random };

/** One try and at most four more: together they wait less than 0.4 seconds. */
export const MAX_TRIES = 5;
const FIRST_WAIT_MS = 25;

/** 25, 50, 100, 200 ms, each shortened by up to half at random, so two writers that met do not meet again. */
export const waitMs = (retry: number, random: number): number => Math.round(FIRST_WAIT_MS * 2 ** retry * (1 - random / 2));

function reasonOf(code: string | undefined): CancelReason {
  switch (code) {
    case undefined:
    case 'None':
      return 'none';
    case 'ConditionalCheckFailed':
      return 'conditionFailed';
    case 'TransactionConflict':
      return 'conflict';
    default:
      return 'other';
  }
}

/** The seam's error for a cancelled transaction of `opCount` operations; any other error as it is. */
export function cancelledError(error: unknown, opCount: number): unknown {
  if (!(error instanceof TransactionCanceledException)) return error;
  return new TransactionCancelledError(Array.from({ length: opCount }, (_, i) => reasonOf(error.CancellationReasons?.[i]?.Code)));
}

/** Refused only because another transaction was busy with an item. With a failed condition the answer is already known: no retry. */
function isBusy(error: unknown): boolean {
  if (error instanceof TransactionConflictException) return true;
  return error instanceof TransactionCancelledError && error.reasons.includes('conflict') && !error.reasons.includes('conditionFailed');
}

/** Runs `write`, again while it is refused as busy. Still busy after the last try: `ConflictError`, which the API answers with 409. */
export async function retryWhileBusy<T>(write: () => Promise<T>, timing: RetryTiming): Promise<T> {
  for (let retry = 0; ; retry += 1) {
    try {
      return await write();
    } catch (error) {
      if (!isBusy(error)) throw error;
      if (retry + 1 >= MAX_TRIES) throw new ConflictError('table');
    }
    await timing.sleep(waitMs(retry, timing.random()));
  }
}
