// A request stays on the version it was sent on. A rebuild of the request index must also find the requests that wait in a stage which only
// an earlier version has: it drops every entry whose request it did not see.
import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION, REQUEST_TYPE_CATALOG } from '@intake/shared/definitions/seed/index';
import type { Definition } from '@intake/shared/definitions/types';
import type { RequestIndexEntry } from '@intake/shared/ports/index';
import { TableRetrievalIndex } from '../../src/adapters/table/repositories/TableRetrievalIndex.ts';
import { bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { rebuildIndex, requestCorpusKey } from '../../src/usecases/retrieval/index.ts';
import { FakeEmbeddingClient } from '../fakes/llm/FakeEmbeddingClient.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { idOf, ok, PEOPLE_WS, submitRequest, type World } from '../workspace/world.ts';

const DEF: Definition = {
  ...INNOVATION_DEFINITION,
  retrieval: { corpora: [{ id: 'requests', kind: 'requests', questionIds: ['basics.title', 'strat.problem'], audience: 'staff' }] },
};
const KEY = requestCorpusKey('innovation');

describe('rebuildIndex with requests on an earlier version', () => {
  it('keeps and writes the entry of every sent request once, whatever version its stage is from, and still no draft', async () => {
    const rt = await buildTestDeps({ people: PEOPLE_WS, bootstrap: false, testSponsor: true });
    await bootstrapDefinitions({ definitions: rt.definitions, store: rt.definitions }, { catalog: REQUEST_TYPE_CATALOG, definitions: { innovation: DEF } });
    const index = new TableRetrievalIndex<RequestIndexEntry>(rt.table);
    rt.deps.retrieval = { index, embeddings: new FakeEmbeddingClient(), embed: false };
    const w = { rt, call: apiFor(rt.deps) } as World;

    const draft = idOf(ok(await w.call('submissions.create', 'sam', { body: { typeId: 'innovation' } }), 201));
    const { id: old } = await submitRequest(w);
    // The next version calls two stages something else: the one the request waits in, and the one a draft is in.
    const def = (await rt.deps.definitions.getPublished('innovation'))!;
    const text = JSON.stringify(def).replaceAll('"triage"', '"firstLook"').replaceAll('"draft"', '"writing"').replaceAll('"kind":"writing"', '"kind":"draft"');
    await rt.deps.definitionStore.publish('innovation', JSON.parse(text) as Definition, def.version, 'renamed', 'system:test');
    const { id: fresh } = await submitRequest(w);
    await rt.queue.idle();

    const result = await rebuildIndex(rt.deps, PEOPLE_WS['ada'], 'innovation');
    expect(result).toMatchObject({ indexed: 2, removed: 0 });
    expect(await index.getEntry(KEY, old)).toMatchObject({ id: old });
    expect(await index.getEntry(KEY, fresh)).toMatchObject({ id: fresh });
    expect(await index.getEntry(KEY, draft)).toBeNull();
  });
});
