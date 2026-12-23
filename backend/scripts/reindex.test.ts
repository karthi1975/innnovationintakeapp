// The reindex command with fakes only: no database server, no network, no embedding endpoint.
import { describe, expect, it } from 'vitest';
import type { RequestIndexEntry } from '@intake/shared/ports/index';
import { TableRetrievalIndex } from '../src/adapters/table/repositories/TableRetrievalIndex.ts';
import { FRONT_DOOR_EXAMPLES } from '../src/local/seed/frontDoor/examples.ts';
import { PAST_REQUESTS } from '../src/local/seed/frontDoor/pastRequests.ts';
import { runSeed } from '../src/local/seed/index.ts';
import { requestCorpusKey } from '../src/usecases/retrieval/index.ts';
import { FakeEmbeddingClient } from '../test/fakes/llm/FakeEmbeddingClient.ts';
import { buildTestDeps } from '../test/helpers/deps.ts';
import { reindexItRequest, reindexLines } from './reindex.ts';

/** E2 to E9 (E1 is a draft with no reference, so it is not indexed) and P1 to P7. */
const INDEXED = FRONT_DOOR_EXAMPLES.filter((e) => e.reference !== null).length + PAST_REQUESTS.length;

async function world(embed: boolean) {
  const rt = await buildTestDeps({ bootstrap: false });
  const index = new TableRetrievalIndex<RequestIndexEntry>(rt.table);
  const embeddings = new FakeEmbeddingClient();
  rt.deps.retrieval = { index, embeddings, embed: false };
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  await rt.queue.idle();
  const seededCalls = embeddings.requests.length;
  rt.deps.retrieval = { index, embeddings, embed };
  return { rt, index, embeddings, seededCalls };
}

describe('local:reindex', () => {
  it('off: rebuilds the entries as words only and makes no embedding call', async () => {
    const { rt, embeddings, index } = await world(false);
    // One stale entry for a request that no longer exists is removed.
    await index.putEntry(requestCorpusKey('itRequest'), { id: 'gone', reference: '', terms: { x: 1 }, length: 1, fieldsHash: 'h', access: { domains: [] }, stage: 'decided', submittedAt: '2026-01-01T00:00:00.000Z', indexedAt: '2026-01-01T00:00:00.000Z', submissionVersion: 1 } as RequestIndexEntry);
    const result = await reindexItRequest(rt.deps);
    expect(result).toEqual({ typeId: 'itRequest', indexed: INDEXED, wordsOnly: 0, removed: 1 });
    expect(INDEXED).toBe(15);
    expect(reindexLines(result, false)).toEqual(['Similar-request index rebuilt for itRequest. Embeddings: off.', `Indexed: ${INDEXED}. Words only: 0. Removed: 1.`]);
    expect(embeddings.requests).toHaveLength(0);
  });

  it('on (fake client): gives every request a vector with one call each', async () => {
    const { rt, embeddings, index } = await world(true);
    const result = await reindexItRequest(rt.deps);
    expect(result).toMatchObject({ indexed: INDEXED, wordsOnly: 0, removed: 0 });
    expect(embeddings.requests).toHaveLength(INDEXED);
    expect((await index.loadCorpus(requestCorpusKey('itRequest'))).entries.every((e) => e.vector !== undefined)).toBe(true);
    expect(reindexLines(result, true)[0]).toContain('Embeddings: on');
  });

  it('says so in plain words when similar-request search is not set up', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
    await expect(reindexItRequest(rt.deps)).rejects.toThrow('Similar-request search is not set up here.');
  });
});
