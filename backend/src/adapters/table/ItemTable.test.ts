import { describe, expect, it } from 'vitest';
import type { CountArgs, ItemTable, QueryArgs } from './ItemTable.ts';

describe('ItemTable (type-level)', () => {
  it('has no scan and no filter', () => {
    type Methods = keyof ItemTable;
    const noScan: 'scan' extends Methods ? false : true = true;
    const noScanLike: Extract<Methods, `${string}can${string}` | `${string}ilter${string}`> extends never ? true : false = true;
    type QueryKeys = keyof QueryArgs | keyof CountArgs;
    const noFilter: Extract<QueryKeys, `${string}ilter${string}`> extends never ? true : false = true;
    expect([noScan, noScanLike, noFilter]).toEqual([true, true, true]);

    const table = {} as ItemTable;
    // @ts-expect-error ItemTable has no scan
    void table.scan;
    const withFilter: QueryArgs = {
      pk: 'x',
      // @ts-expect-error QueryArgs has no filter option
      filter: { attribute: 'a', value: 1 },
    };
    const withFilterExpression: QueryArgs = {
      pk: 'x',
      // @ts-expect-error QueryArgs has no filter expression
      filterExpression: 'a = :a',
    };
    expect([withFilter, withFilterExpression]).toHaveLength(2);
  });

  it('only allows beginsWith and between sort conditions', () => {
    const ok: QueryArgs = { pk: 'x', sk: { beginsWith: 'V#' } };
    // @ts-expect-error contains is not a key condition
    const bad: QueryArgs = { pk: 'x', sk: { contains: 'V#' } };
    expect([ok, bad]).toHaveLength(2);
  });
});
