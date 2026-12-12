// The concurrency guarantees, proved on the real engine (DynamoDB Local) as well as on the in-memory fake.
// Skipped unless DYNAMODB_LOCAL_ENDPOINT is set (`npm run test:contracts` sets it), so `test:run` needs no Docker.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { apiFor, PEOPLE, ROUND1_COMPLETE } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { referenceRaceTests } from './referenceRace.suite.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('submitter API on DynamoDB Local', () => {
  guardToDynamoLocal();
  let dispose: () => Promise<void>;
  let call: ReturnType<typeof apiFor>;
  let rt: Awaited<ReturnType<typeof buildTestDeps>>;

  beforeAll(async () => {
    const fresh = await freshDynamoTable();
    dispose = fresh.dispose;
    rt = await buildTestDeps({ people: PEOPLE, table: fresh.table });
    call = apiFor(rt.deps);
  });
  afterAll(async () => dispose?.());

  const draftFilled = async (who: string): Promise<{ id: string; version: number }> => {
    const d = await call('submissions.create', who, { body: { typeId: 'innovation' } });
    const id = d.body.view.id as string;
    const s = await call('submissions.saveAnswers', who, { params: { id }, body: { viewId: 'round1', answers: ROUND1_COMPLETE, expectedVersion: 1 } });
    expect(s.status).toBe(200);
    return { id, version: s.body.version };
  };

  it('concurrent saves on one version: exactly one succeeds', async () => {
    const d = await call('submissions.create', 'sam', { body: { typeId: 'innovation' } });
    const id = d.body.view.id as string;
    const rs = await Promise.all(['a', 'b', 'c', 'd'].map((v) => call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.description': v }, expectedVersion: 1 } })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
  });

  it('concurrent submits of one draft: exactly one succeeds', async () => {
    const { id, version } = await draftFilled('sam');
    const rs = await Promise.all([1, 2, 3].map(() => call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: version } })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it('references are unique and sequential across concurrent submits (and resolve)', async () => {
    const before = (await rt.deps.submissionReader.findIdByReference('INN-2026-0001')) === null ? 0 : 1;
    const drafts = await Promise.all(['sam', 'jamie', 'sam', 'jamie', 'sam', 'jamie'].map(async (who) => ({ who, ...(await draftFilled(who)) })));
    const rs = await Promise.all(drafts.map((d) => call('submissions.transition', d.who, { params: { id: d.id }, body: { transitionId: 'submit', expectedVersion: d.version } })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    const numbers = rs.map((r) => Number((r.body.reference as string).slice(-4))).sort((a, b) => a - b);
    expect(new Set(numbers).size).toBe(6);
    // Consecutive: the earlier test's one submit took a number, so these six follow it.
    expect(numbers[5]! - numbers[0]!).toBe(5);
    expect(before).toBe(1);
    for (const r of rs) expect(await rt.deps.submissionReader.findIdByReference(r.body.reference)).not.toBeNull();
  });

  describe('reference numbers under concurrent submits', () => {
    referenceRaceTests(() => call, () => (ref) => rt.deps.submissionReader.findIdByReference(ref));
  });

  it('seed scenarios load through the use-cases and a second run changes nothing', async () => {
    const fresh = await freshDynamoTable();
    try {
      const seeded = await buildTestDeps({ bootstrap: false, table: fresh.table });
      await runSeed(seeded.deps);
      const reader = seeded.deps.submissionReader;
      const count = async (): Promise<number[]> => [await reader.countByUser('local-oid-sam-ortiz'), await reader.countByStage('innovation', 'triage')];
      const before = await count();
      // D-52: enough sample requests to need a second page, counted by the index and equal to what paging returns.
      expect(before[0]).toBeGreaterThanOrEqual(14);
      expect(before[1]).toBeGreaterThanOrEqual(30);
      let seen = 0;
      let cursor: string | undefined;
      do {
        const page = await reader.listByUser('local-oid-sam-ortiz', { limit: 7, ...(cursor ? { cursor } : {}) });
        seen += page.items.length;
        cursor = page.cursor;
      } while (cursor);
      expect(seen).toBe(before[0]);
      await runSeed(seeded.deps);
      expect(await count()).toEqual(before);
    } finally {
      await fresh.dispose();
    }
    // Two seed runs and a paged read on DynamoDB Local take a few seconds; under a busy machine the default 5 s is too tight.
  }, 60_000);
});
