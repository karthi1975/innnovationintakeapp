// The driver seam (ARCH ADR-3, "Table seam"). The only production implementation is
// `DynamoItemTable`; `MemoryItemTable` (backend/test) implements it for unit tests only.
//
// Deliberately absent: scan, and any filter expression. Every read is a key lookup or a key-condition
// query, so a missing index key shows up as a missing item rather than a slow, costly scan.
import type { IndexName } from './schema.ts';

export type { IndexName } from './schema.ts';

export interface ItemKey {
  pk: string;
  sk: string;
}

/** A stored item: table keys, optional index keys (`gsi1pk`...), and attributes. */
export type TableItem = ItemKey & { [attribute: string]: unknown };

/** Guards a write. `notExistsOrExpired` passes when the item is absent or its `ttl` <= `nowEpochSeconds`. */
export type Condition =
  | { kind: 'notExists' }
  | { kind: 'versionEquals'; value: number; attribute?: string }
  | { kind: 'attrEquals'; attribute: string; value: string | number | boolean }
  /** A numeric counter equals `value`; a missing item or attribute counts as 0. */
  | { kind: 'counterEquals'; attribute: string; value: number }
  | { kind: 'notExistsOrExpired'; nowEpochSeconds: number };

export type TransactOp =
  | { kind: 'put'; item: TableItem; condition?: Condition }
  | { kind: 'delete'; key: ItemKey; condition?: Condition }
  | { kind: 'conditionCheck'; key: ItemKey; condition: Condition }
  /** Adds `by` to a numeric attribute (starting from 0). The new value is not returned; use `increment`. */
  | { kind: 'increment'; key: ItemKey; attribute: string; by: number; condition?: Condition };

/** Sort-key condition. Only these two exist. */
export type SortCondition = { beginsWith: string } | { between: readonly [string, string] };

/**
 * Key conditions only: partition key equality plus an optional sort condition. There is no filter
 * option, by design. `consistent` is rejected on a GSI (DynamoDB does not support it).
 */
export interface QueryArgs {
  /** Omit for the base table. */
  index?: IndexName;
  pk: string;
  sk?: SortCondition;
  /** Ascending when true or omitted. */
  forward?: boolean;
  limit?: number;
  /** Opaque value from a previous page. */
  cursor?: string;
  consistent?: boolean;
}

export type CountArgs = Omit<QueryArgs, 'limit' | 'cursor'>;

export interface QueryResult {
  items: TableItem[];
  /** Absent on the last page. */
  cursor?: string;
}

/** Why one operation of a transaction was cancelled. */
export type CancelReason = 'none' | 'conditionFailed' | 'conflict' | 'other';

/** Thrown by `query` for a `cursor` this table did not give (damaged, made up, or from another query). The API answers 400, never 500. */
export class InvalidCursorError extends Error {
  constructor() {
    super('invalid cursor');
    this.name = 'InvalidCursorError';
  }
}

/** Thrown by `transact` when any condition fails; `reasons[i]` belongs to `ops[i]`. */
export class TransactionCancelledError extends Error {
  readonly reasons: readonly CancelReason[];
  constructor(reasons: readonly CancelReason[]) {
    super('transaction cancelled');
    this.name = 'TransactionCancelledError';
    this.reasons = reasons;
  }
}

/**
 * Contract (one suite runs against the fake and DynamoDB Local):
 * - `get` returns the item or null; `consistent` defaults to false.
 * - `query` returns items in sort-key order for the key (descending when `forward` is false),
 *   at most `limit`, with a `cursor` while more remain. A GSI query only returns items that carry
 *   both of that index's key attributes (sparse).
 * - `count` returns the number of matching items without returning them.
 * - `transact` applies all ops or none (at most 100). A failed condition throws
 *   `TransactionCancelledError` and changes nothing.
 * - `transact` and `increment` wait and try again while another transaction holds an item (AWS only). Still held
 *   after a few tries, they throw `ConflictError` (the API answers 409); nothing was written.
 * - `increment` atomically adds to a counter and returns the new value; concurrent callers never
 *   see the same value. It is not part of a transaction, so a later failure leaves a gap.
 */
export interface ItemTable {
  get(key: ItemKey, opts?: { consistent?: boolean }): Promise<TableItem | null>;
  query(args: QueryArgs): Promise<QueryResult>;
  count(args: CountArgs): Promise<number>;
  transact(ops: readonly TransactOp[]): Promise<void>;
  increment(key: ItemKey, attribute: string, by: number): Promise<number>;
}
