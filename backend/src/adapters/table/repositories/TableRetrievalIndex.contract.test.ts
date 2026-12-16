// Contract suite for `RetrievalIndexStore` over the table adapter. Runs over `MemoryItemTable`, and over DynamoDB Local
// (skipped unless DYNAMODB_LOCAL_ENDPOINT is set).
import { beforeEach, describe, expect, it } from 'vitest';
import type { RequestIndexEntry, RetrievalIndexStore } from '@intake/shared/ports/retrieval';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from '@intake/shared/ports/retrieval';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../../../../test/contracts/dynamoEnv.ts';
import { MemoryItemTable } from '../../../../test/fakes/memoryItemTable.ts';
import type { ItemTable } from '../ItemTable.ts';
import { keys } from '../mappers/keys.ts';
import { sampleRequest } from '../mappers/retrieval.test.ts';
import { TableRetrievalIndex } from './TableRetrievalIndex.ts';

const CORPUS = 'REQ#itRequest';

interface Env {
  table: ItemTable;
  make: (pageSize?: number) => RetrievalIndexStore<RequestIndexEntry>;
  dispose: () => Promise<void>;
}

const vec = (seed: number): Float32Array => {
  const v = new Float32Array(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < v.length; i += 1) v[i] = Math.sin(seed * 7919 + i) / 3;
  return v;
};

export function runRetrievalContract(name: string, makeEnv: () => Promise<Env>): void {
  describe(`retrieval index store on ${name}`, () => {
    let env: Env;
    let store: RetrievalIndexStore<RequestIndexEntry>;
    beforeEach(async () => {
      env = await makeEnv();
      store = env.make();
      return () => env.dispose();
    });

    it('is empty before any write', async () => {
      expect(await store.getMeta(CORPUS)).toBeNull();
      expect(await store.getEntry(CORPUS, 'S1')).toBeNull();
      expect(await store.loadCorpus(CORPUS)).toEqual({ meta: null, entries: [] });
    });

    it('put then get returns the entry; META counts it at version 1', async () => {
      const e = sampleRequest('S1');
      await store.putEntry(CORPUS, e);
      expect(await store.getEntry(CORPUS, 'S1')).toEqual(e);
      expect(await store.getMeta(CORPUS)).toEqual({ count: 1, version: 1, model: EMBEDDING_MODEL });
    });

    it('replacing an entry raises the version but not the count', async () => {
      await store.putEntry(CORPUS, sampleRequest('S1'));
      await store.putEntry(CORPUS, sampleRequest('S1', { stage: 'decided', terms: { gamma: 2 } }));
      expect(await store.getMeta(CORPUS)).toMatchObject({ count: 1, version: 2 });
      expect(await store.getEntry(CORPUS, 'S1')).toMatchObject({ stage: 'decided', terms: { gamma: 2 } });
    });

    it('version rises on each write and count stays correct across puts and deletes', async () => {
      await store.putEntry(CORPUS, sampleRequest('S1'));
      await store.putEntry(CORPUS, sampleRequest('S2'));
      await store.putEntry(CORPUS, sampleRequest('S3'));
      expect(await store.getMeta(CORPUS)).toMatchObject({ count: 3, version: 3 });
      await store.deleteEntry(CORPUS, 'S2');
      expect(await store.getMeta(CORPUS)).toMatchObject({ count: 2, version: 4 });
      expect(await store.getEntry(CORPUS, 'S2')).toBeNull();
      const { entries } = await store.loadCorpus(CORPUS);
      expect(entries.map((x) => x.id)).toEqual(['S1', 'S3']);
    });

    it('deleting a missing entry succeeds and does not raise the version', async () => {
      await store.deleteEntry(CORPUS, 'NOPE');
      expect(await store.getMeta(CORPUS)).toBeNull();
      await store.putEntry(CORPUS, sampleRequest('S1'));
      await store.deleteEntry(CORPUS, 'NOPE');
      expect(await store.getMeta(CORPUS)).toMatchObject({ count: 1, version: 1 });
    });

    it('round-trips a 1,536-dimension float32 vector bit-exact and records the model', async () => {
      const v = vec(1);
      await store.putEntry(CORPUS, sampleRequest('S1', { vector: v, vectorModel: EMBEDDING_MODEL, vectorDims: EMBEDDING_DIMENSIONS, vectorHash: 'h'.repeat(64) }));
      const back = await store.getEntry(CORPUS, 'S1');
      expect(back?.vector).toBeInstanceOf(Float32Array);
      expect(back?.vector?.length).toBe(EMBEDDING_DIMENSIONS);
      expect(Array.from(new Uint32Array(back!.vector!.buffer, back!.vector!.byteOffset, EMBEDDING_DIMENSIONS))).toEqual(Array.from(new Uint32Array(v.buffer)));
      expect(back).toMatchObject({ vectorModel: EMBEDDING_MODEL, vectorDims: EMBEDDING_DIMENSIONS, vectorHash: 'h'.repeat(64) });
    });

    it('loadCorpus follows pages: 60 entries with vectors across small pages', async () => {
      const paged = env.make(7);
      for (let i = 0; i < 60; i += 1) await paged.putEntry(CORPUS, sampleRequest(`S${String(i).padStart(3, '0')}`, { vector: vec(i), vectorModel: EMBEDDING_MODEL, vectorDims: EMBEDDING_DIMENSIONS }));
      const { meta, entries } = await paged.loadCorpus(CORPUS);
      expect(meta).toMatchObject({ count: 60, version: 60 });
      expect(entries).toHaveLength(60);
      expect(new Set(entries.map((e) => e.id)).size).toBe(60);
      expect(entries[0]?.vector?.[5]).toBe(vec(0)[5]);
    });

    it('loadCorpus returns more than one default page', async () => {
      for (let i = 0; i < 120; i += 1) await store.putEntry(CORPUS, sampleRequest(`S${String(i).padStart(3, '0')}`));
      const { meta, entries } = await store.loadCorpus(CORPUS);
      expect(entries).toHaveLength(120);
      expect(meta?.count).toBe(120);
    });

    it('corpora are separate partitions', async () => {
      await store.putEntry(CORPUS, sampleRequest('S1'));
      await store.putEntry('REQ#other', sampleRequest('S2'));
      expect((await store.loadCorpus(CORPUS)).entries.map((e) => e.id)).toEqual(['S1']);
      expect(await store.getMeta('REQ#other')).toMatchObject({ count: 1, version: 1 });
    });

    it('the stored item holds no request text', async () => {
      await store.putEntry(CORPUS, sampleRequest('S1', { vector: vec(2), vectorModel: EMBEDDING_MODEL, vectorDims: EMBEDDING_DIMENSIONS, vectorHash: 'h' }));
      const item = await env.table.get(keys.simIndexEntry(CORPUS, 'S1'), { consistent: true });
      expect(item).not.toBeNull();
      const allowed = new Set(['pk', 'sk', 'entity', 'id', 'reference', 'terms', 'length', 'fieldsHash', 'vector', 'vectorModel', 'vectorDims', 'vectorHash', 'access', 'stage', 'submittedAt', 'indexedAt', 'submissionVersion']);
      expect(Object.keys(item!).filter((k) => !allowed.has(k))).toEqual([]);
      for (const [term, n] of Object.entries(item!['terms'] as Record<string, unknown>)) {
        expect(term).toMatch(/^[\p{L}\p{N}_-]+$/u);
        expect(typeof n).toBe('number');
      }
    });
  });
}

runRetrievalContract('the table adapter over MemoryItemTable', async () => {
  const table = new MemoryItemTable();
  return { table, make: (pageSize) => new TableRetrievalIndex<RequestIndexEntry>(table, pageSize), dispose: async () => undefined };
});

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runRetrievalContract('the table adapter over DynamoDB Local', async () => {
    const { table, dispose } = await freshDynamoTable();
    return { table, make: (pageSize) => new TableRetrievalIndex<RequestIndexEntry>(table, pageSize), dispose };
  });
});
