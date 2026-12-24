// One contract suite for the `ItemTable` seam. It runs against `MemoryItemTable` (unit tests) and against
// DynamoDB Local (npm run test:contracts), which is how the fake is held to the real engine's behaviour.
import { describe, expect, it } from 'vitest';
import { InvalidCursorError, TransactionCancelledError, type ItemTable, type TableItem, type TransactOp } from '../../src/adapters/table/ItemTable.ts';

const uid = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const put = (pk: string, sk: string, extra: Record<string, unknown> = {}): TransactOp => ({ kind: 'put', item: { pk, sk, ...extra } });

async function cancelled(p: Promise<unknown>): Promise<TransactionCancelledError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(TransactionCancelledError);
    return e as TransactionCancelledError;
  }
  throw new Error('expected the transaction to be cancelled');
}

export function runItemTableContract(name: string, make: () => Promise<{ table: ItemTable; dispose: () => Promise<void> }>): void {
  describe(`ItemTable contract: ${name}`, () => {
    const withTable = async (fn: (t: ItemTable) => Promise<void>): Promise<void> => {
      const { table, dispose } = await make();
      try {
        await fn(table);
      } finally {
        await dispose();
      }
    };

    it('stores and returns an item, and null when absent; undefined attributes are dropped', () =>
      withTable(async (t) => {
        await t.transact([put('A', '1', { n: 1, s: 'x', nested: { a: [1, 2], b: undefined }, empty: '' })]);
        const got = await t.get({ pk: 'A', sk: '1' });
        expect(got).toEqual({ pk: 'A', sk: '1', n: 1, s: 'x', nested: { a: [1, 2] }, empty: '' });
        expect(await t.get({ pk: 'A', sk: 'missing' })).toBeNull();
        expect(await t.get({ pk: 'A', sk: '1' }, { consistent: true })).not.toBeNull();
      }));

    it('notExists: a second put of the same key is cancelled and changes nothing', () =>
      withTable(async (t) => {
        await t.transact([{ kind: 'put', item: { pk: 'A', sk: '1', v: 1 }, condition: { kind: 'notExists' } }]);
        const err = await cancelled(t.transact([{ kind: 'put', item: { pk: 'A', sk: '1', v: 2 }, condition: { kind: 'notExists' } }]));
        expect(err.reasons).toEqual(['conditionFailed']);
        expect((await t.get({ pk: 'A', sk: '1' }))?.['v']).toBe(1);
      }));

    it('versionEquals (default and named attribute) and attrEquals', () =>
      withTable(async (t) => {
        await t.transact([put('A', '1', { version: 3, revision: 7, status: 'open', flag: true })]);
        await t.transact([{ kind: 'put', item: { pk: 'A', sk: '1', version: 4, revision: 7, status: 'open', flag: true }, condition: { kind: 'versionEquals', value: 3 } }]);
        await cancelled(t.transact([{ kind: 'put', item: { pk: 'A', sk: '1', version: 5 }, condition: { kind: 'versionEquals', value: 3 } }]));
        await t.transact([{ kind: 'conditionCheck', key: { pk: 'A', sk: '1' }, condition: { kind: 'versionEquals', attribute: 'revision', value: 7 } }]);
        await cancelled(t.transact([{ kind: 'conditionCheck', key: { pk: 'A', sk: '1' }, condition: { kind: 'versionEquals', attribute: 'revision', value: 8 } }]));
        await t.transact([{ kind: 'conditionCheck', key: { pk: 'A', sk: '1' }, condition: { kind: 'attrEquals', attribute: 'status', value: 'open' } }]);
        await t.transact([{ kind: 'conditionCheck', key: { pk: 'A', sk: '1' }, condition: { kind: 'attrEquals', attribute: 'flag', value: true } }]);
        await cancelled(t.transact([{ kind: 'conditionCheck', key: { pk: 'A', sk: '1' }, condition: { kind: 'attrEquals', attribute: 'status', value: 'closed' } }]));
        // a missing item never satisfies a version condition
        await cancelled(t.transact([{ kind: 'conditionCheck', key: { pk: 'A', sk: 'none' }, condition: { kind: 'versionEquals', value: 1 } }]));
      }));

    it('counterEquals treats a missing item or attribute as 0 and otherwise compares the number (M4)', () =>
      withTable(async (t) => {
        const key = { pk: 'C', sk: 'seq' };
        const check = (value: number) => t.transact([{ kind: 'conditionCheck', key, condition: { kind: 'counterEquals', attribute: 'count', value } }]);
        await check(0);
        await cancelled(check(1));
        await t.transact([{ kind: 'increment', key, attribute: 'count', by: 1 }]);
        await check(1);
        await cancelled(check(0));
        await t.transact([{ kind: 'put', item: { pk: 'C', sk: 'bare' }, condition: { kind: 'notExists' } }]);
        await t.transact([{ kind: 'conditionCheck', key: { pk: 'C', sk: 'bare' }, condition: { kind: 'counterEquals', attribute: 'count', value: 0 } }]);
      }));

    it('notExistsOrExpired passes when absent or expired and fails while the ttl is in the future', () =>
      withTable(async (t) => {
        const cond = { kind: 'notExistsOrExpired', nowEpochSeconds: 1000 } as const;
        await t.transact([{ kind: 'put', item: { pk: 'L', sk: 'lock', ttl: 2000 }, condition: cond }]);
        await cancelled(t.transact([{ kind: 'put', item: { pk: 'L', sk: 'lock', ttl: 3000 }, condition: cond }]));
        await t.transact([{ kind: 'put', item: { pk: 'L', sk: 'lock', ttl: 3000 }, condition: { kind: 'notExistsOrExpired', nowEpochSeconds: 2000 } }]);
        expect((await t.get({ pk: 'L', sk: 'lock' }))?.['ttl']).toBe(3000);
      }));

    it('is all or nothing, and reports which operation failed', () =>
      withTable(async (t) => {
        await t.transact([put('A', 'taken')]);
        const err = await cancelled(
          t.transact([
            put('A', 'new-1'),
            { kind: 'put', item: { pk: 'A', sk: 'taken' }, condition: { kind: 'notExists' } },
            put('A', 'new-2'),
          ]),
        );
        expect(err.reasons).toEqual(['none', 'conditionFailed', 'none']);
        expect(await t.get({ pk: 'A', sk: 'new-1' })).toBeNull();
        expect(await t.get({ pk: 'A', sk: 'new-2' })).toBeNull();
      }));

    it('delete removes an item; a conditional delete can be refused', () =>
      withTable(async (t) => {
        await t.transact([put('A', '1', { version: 1 })]);
        await cancelled(t.transact([{ kind: 'delete', key: { pk: 'A', sk: '1' }, condition: { kind: 'versionEquals', value: 2 } }]));
        await t.transact([{ kind: 'delete', key: { pk: 'A', sk: '1' }, condition: { kind: 'versionEquals', value: 1 } }]);
        expect(await t.get({ pk: 'A', sk: '1' })).toBeNull();
      }));

    it('rejects two operations on one item and more than 100 operations', () =>
      withTable(async (t) => {
        await expect(t.transact([put('A', '1'), put('A', '1')])).rejects.toThrow();
        const many = Array.from({ length: 101 }, (_, i) => put('B', String(i)));
        await expect(t.transact(many)).rejects.toThrow();
        expect(await t.get({ pk: 'B', sk: '0' })).toBeNull();
      }));

    it('increment returns distinct values to concurrent callers', () =>
      withTable(async (t) => {
        const key = { pk: 'COUNTER', sk: `REF#${uid()}` };
        expect(await t.increment(key, 'seq', 1)).toBe(1);
        const values = await Promise.all(Array.from({ length: 10 }, () => t.increment(key, 'seq', 1)));
        expect([...values].sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
        expect((await t.get(key, { consistent: true }))?.['seq']).toBe(11);
      }));

    it('an increment inside a transaction adds to the attribute and honours its condition', () =>
      withTable(async (t) => {
        const key = { pk: 'C', sk: '1' };
        await t.transact([{ kind: 'increment', key, attribute: 'seq', by: 2 }]);
        await t.transact([{ kind: 'increment', key, attribute: 'seq', by: 3 }]);
        expect((await t.get(key))?.['seq']).toBe(5);
        await cancelled(t.transact([{ kind: 'increment', key, attribute: 'seq', by: 1, condition: { kind: 'attrEquals', attribute: 'seq', value: 99 } }]));
        expect((await t.get(key))?.['seq']).toBe(5);
      }));

    it('queries in sort order, descending, by prefix and by range', () =>
      withTable(async (t) => {
        await t.transact(['a1', 'a2', 'a3', 'b1'].map((sk) => put('P', sk, { sk2: sk })));
        await t.transact([put('Q', 'a1')]);
        const asc = await t.query({ pk: 'P' });
        expect(asc.items.map((i) => i.sk)).toEqual(['a1', 'a2', 'a3', 'b1']);
        expect(asc.cursor).toBeUndefined();
        expect((await t.query({ pk: 'P', forward: false })).items.map((i) => i.sk)).toEqual(['b1', 'a3', 'a2', 'a1']);
        expect((await t.query({ pk: 'P', sk: { beginsWith: 'a' } })).items.map((i) => i.sk)).toEqual(['a1', 'a2', 'a3']);
        expect((await t.query({ pk: 'P', sk: { between: ['a2', 'b1'] } })).items.map((i) => i.sk)).toEqual(['a2', 'a3', 'b1']);
        expect((await t.query({ pk: 'P', consistent: true })).items).toHaveLength(4);
        expect((await t.query({ pk: 'none' })).items).toEqual([]);
      }));

    it('pages with an exact cursor: present only while more remain', () =>
      withTable(async (t) => {
        await t.transact(['1', '2', '3', '4', '5'].map((sk) => put('P', sk)));
        const first = await t.query({ pk: 'P', limit: 2 });
        expect(first.items.map((i) => i.sk)).toEqual(['1', '2']);
        expect(first.cursor).toBeDefined();
        const second = await t.query({ pk: 'P', limit: 2, ...(first.cursor ? { cursor: first.cursor } : {}) });
        expect(second.items.map((i) => i.sk)).toEqual(['3', '4']);
        const third = await t.query({ pk: 'P', limit: 2, ...(second.cursor ? { cursor: second.cursor } : {}) });
        expect(third.items.map((i) => i.sk)).toEqual(['5']);
        expect(third.cursor).toBeUndefined();
        // a page that ends exactly on the last item has no cursor
        const exact = await t.query({ pk: 'P', limit: 5 });
        expect(exact.items).toHaveLength(5);
        expect(exact.cursor).toBeUndefined();
        // descending paging
        const d1 = await t.query({ pk: 'P', limit: 3, forward: false });
        const d2 = await t.query({ pk: 'P', limit: 3, forward: false, ...(d1.cursor ? { cursor: d1.cursor } : {}) });
        expect([...d1.items, ...d2.items].map((i) => i.sk)).toEqual(['5', '4', '3', '2', '1']);
        await expect(t.query({ pk: 'P', limit: 0 })).rejects.toThrow();
      }));

    it('a page link that is not one this table gave is refused as an invalid cursor, not as a server fault (S8)', () =>
      withTable(async (t) => {
        await t.transact(['1', '2', '3'].map((sk) => put('P', sk)));
        const b64 = (text: string): string => Buffer.from(text).toString('base64url');
        for (const bad of ['!!!', b64('not json'), b64('[]'), b64('null'), b64('7'), b64('{"nope":1}'), b64('{"pk":1,"sk":2}'), b64('{"pk":"P"}')]) {
          await expect(t.query({ pk: 'P', limit: 1, cursor: bad }), bad).rejects.toBeInstanceOf(InvalidCursorError);
        }
        // A real one still works.
        const first = await t.query({ pk: 'P', limit: 1 });
        expect((await t.query({ pk: 'P', limit: 1, cursor: first.cursor! })).items.map((i) => i.sk)).toEqual(['2']);
      }));

    it('count matches the query without returning items', () =>
      withTable(async (t) => {
        await t.transact(['a1', 'a2', 'b1'].map((sk) => put('P', sk)));
        expect(await t.count({ pk: 'P' })).toBe(3);
        expect(await t.count({ pk: 'P', sk: { beginsWith: 'a' } })).toBe(2);
        expect(await t.count({ pk: 'none' })).toBe(0);
      }));

    it('a GSI holds only items with both of its keys (sparse), returns projected attributes, and refuses consistent reads', () =>
      withTable(async (t) => {
        const tag = uid();
        const both = { pk: 'S#1', sk: 'AGG', gsi1pk: `USER#${tag}`, gsi1sk: '2026-01-02#1', title: 'T', stage: 'draft', secret: 'not projected' } as TableItem;
        await t.transact([
          { kind: 'put', item: both },
          { kind: 'put', item: { pk: 'S#2', sk: 'AGG', gsi1pk: `USER#${tag}`, title: 'only the partition key' } },
          { kind: 'put', item: { pk: 'S#3', sk: 'AGG', gsi1pk: `USER#${tag}`, gsi1sk: '2026-01-03#3', title: 'later', stage: 'draft' } },
        ]);
        const asc = await t.query({ index: 'GSI1', pk: `USER#${tag}` });
        expect(asc.items.map((i) => i.pk)).toEqual(['S#1', 'S#3']);
        expect(asc.items[0]?.['title']).toBe('T');
        expect(asc.items[0]?.['secret']).toBeUndefined();
        expect((await t.query({ index: 'GSI1', pk: `USER#${tag}`, forward: false })).items.map((i) => i.pk)).toEqual(['S#3', 'S#1']);
        expect(await t.count({ index: 'GSI1', pk: `USER#${tag}` })).toBe(2);
        const page = await t.query({ index: 'GSI1', pk: `USER#${tag}`, limit: 1 });
        expect(page.cursor).toBeDefined();
        const rest = await t.query({ index: 'GSI1', pk: `USER#${tag}`, limit: 1, ...(page.cursor ? { cursor: page.cursor } : {}) });
        expect(rest.items.map((i) => i.pk)).toEqual(['S#3']);
        expect(rest.cursor).toBeUndefined();
        await expect(t.query({ index: 'GSI1', pk: `USER#${tag}`, consistent: true })).rejects.toThrow();
      }));

    it('an update that changes a GSI key moves the item between partitions', () =>
      withTable(async (t) => {
        const tag = uid();
        const item = (stage: string): TableItem => ({ pk: 'S#1', sk: 'AGG', gsi2pk: `STAGE#${tag}#${stage}`, gsi2sk: 'x#1', stage });
        await t.transact([{ kind: 'put', item: item('draft') }]);
        expect(await t.count({ index: 'GSI2', pk: `STAGE#${tag}#draft` })).toBe(1);
        await t.transact([{ kind: 'put', item: item('triage') }]);
        expect(await t.count({ index: 'GSI2', pk: `STAGE#${tag}#draft` })).toBe(0);
        expect(await t.count({ index: 'GSI2', pk: `STAGE#${tag}#triage` })).toBe(1);
      }));
  });
}
