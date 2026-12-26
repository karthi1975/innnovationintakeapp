// `listByStage` in both directions, on the in-memory table and on DynamoDB Local (skipped unless DYNAMODB_LOCAL_ENDPOINT is set).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from './dynamoEnv.ts';

function stageOrderContract(make: () => Promise<{ table: ItemTable; dispose?: () => Promise<void> }>): void {
  let reader: Awaited<ReturnType<typeof buildTestDeps>>['deps']['submissionReader'];
  let dispose: (() => Promise<void>) | undefined;
  /** Oldest first; the last two entered the stage at the same instant. */
  const ids: string[] = [];

  beforeAll(async () => {
    const made = await make();
    dispose = made.dispose;
    const { deps } = await buildTestDeps({ table: made.table });
    reader = deps.submissionReader;
    const at = [1, 2, 3, 4, 5, 6, 6];
    const rows = at.map((n, i) =>
      makeAggregate({ id: `01STAGEORDER${i}`, stage: 'triage', stageEnteredAt: `2026-01-06T09:00:0${n}.000Z`, updatedAt: `2026-02-0${8 - i}T09:00:00.000Z` }),
    );
    ids.push(...rows.map((r) => r.id));
    for (const r of [...rows].sort(() => -1)) await deps.submissionWriter.create(r, []);
    await deps.submissionWriter.create(makeAggregate({ stage: 'assessment', stageEnteredAt: '2026-03-01T09:00:00.000Z' }), []);
  });
  afterAll(async () => dispose?.());

  const pages = async (opts: { newestFirst?: boolean }, limit: number): Promise<string[][]> => {
    const out: string[][] = [];
    let cursor: string | undefined;
    do {
      const page = await reader.listByStage('innovation', 'triage', { limit, ...opts, ...(cursor ? { cursor } : {}) });
      out.push(page.items.map((s) => s.id));
      cursor = page.cursor;
    } while (cursor);
    return out;
  };

  it('oldest first when nothing is said, as before', async () => {
    expect((await reader.listByStage('innovation', 'triage')).items.map((s) => s.id)).toEqual(ids);
    expect((await pages({}, 3)).flat()).toEqual(ids);
    expect((await pages({ newestFirst: false }, 3)).flat()).toEqual(ids);
  });

  it('newest first, and the pages follow each other with nothing twice and nothing left out', async () => {
    const newest = [...ids].reverse();
    expect((await reader.listByStage('innovation', 'triage', { newestFirst: true })).items.map((s) => s.id)).toEqual(newest);
    const read = await pages({ newestFirst: true }, 3);
    expect(read[0]).toEqual(newest.slice(0, 3));
    expect(read.flat()).toEqual(newest);
  });
}

describe('listByStage order (in-memory table)', () => stageOrderContract(async () => ({ table: new MemoryItemTable() })));

describe.skipIf(!DYNAMO_ENDPOINT)('listByStage order (DynamoDB Local)', () => {
  guardToDynamoLocal();
  stageOrderContract(freshDynamoTable);
});
