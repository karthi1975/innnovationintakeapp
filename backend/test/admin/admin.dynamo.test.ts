// The editor's concurrency guarantees and the definition-only proof, on the real engine (DynamoDB Local).
// Skipped unless DYNAMODB_LOCAL_ENDPOINT is set, like the other engine tests.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { buildMinimalType, makeAdminWorld, ok, type AdminWorld } from './world.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('admin API on DynamoDB Local', () => {
  guardToDynamoLocal();
  let dispose: () => Promise<void>;
  let w: AdminWorld;

  beforeAll(async () => {
    const fresh = await freshDynamoTable();
    dispose = fresh.dispose;
    w = await makeAdminWorld(fresh.table);
  });
  afterAll(async () => dispose?.());

  const edit = (typeId: string, who: string, baseRevision: number, e: DefinitionEdit) => w.call('admin.draft.edit', who, { params: { typeId }, body: { baseRevision, edit: e } });
  const revisionOf = async (typeId: string): Promise<number> => (await w.call('admin.draft.get', 'ada', { params: { typeId } })).body.draft.revision;
  const help = (text: string): DefinitionEdit => ({ op: 'update', collection: 'question', id: 'basics.title', set: { help: text } });

  it('concurrent edits of the same entity: exactly one succeeds; of different entities: all succeed', async () => {
    ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201);
    const rev = await revisionOf('innovation');
    const same = await Promise.all(['ada', 'ada2', 'ada', 'ada2'].map((who, i) => edit('innovation', who, rev, help(`Why we ask: ${i}.`))));
    expect(same.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    const rev2 = await revisionOf('innovation');
    const ids = ['strat.problem', 'strat.priorities', 'strat.regulatoryTrends', 'strat.sponsor'];
    const different = await Promise.all(ids.map((id, i) => edit('innovation', i % 2 ? 'ada2' : 'ada', rev2, { op: 'update', collection: 'question', id, set: { help: `Why we ask: ${id}.` } })));
    expect(different.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const draft = (await w.call('admin.draft.get', 'ada', { params: { typeId: 'innovation' } })).body.draft;
    for (const id of ids) expect(draft.definition.questions.find((q: { id: string }) => q.id === id).help).toBe(`Why we ask: ${id}.`);
    expect(draft.revision).toBe(rev2 + ids.length);
  });

  it('of concurrent publishes exactly one wins; existing requests keep their version; version 1 stays readable', async () => {
    const created = ok(await w.call('submissions.create', 'sam', { body: { typeId: 'innovation' } }), 201);
    const id = created.body.view.id as string;
    const body = { baseRevision: await revisionOf('innovation'), notes: 'Engine test.', acknowledgeWarnings: true };
    const both = await Promise.all([w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body }), w.call('admin.draft.publish', 'ada2', { params: { typeId: 'innovation' }, body })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await w.rt.deps.definitions.listVersions('innovation')).toEqual([2, 1]);
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.definitionVersion).toBe(1);
    const v1 = ok(await w.call('types.getDefinition', 'bea', { params: { typeId: 'innovation', version: '1' } }));
    expect(v1.body.version).toBe(1);
    expect((await w.call('submissions.create', 'jamie', { body: { typeId: 'innovation' } })).body.definitionVersion).toBe(2);
  });

  it('a second request type goes from nothing to a submitted request through the API alone, and its code is then fixed', async () => {
    const revision = await buildMinimalType(w, 'facilities', 'fac');
    ok(await w.call('admin.draft.publish', 'ada', { params: { typeId: 'facilities' }, body: { baseRevision: revision, acknowledgeWarnings: true } }));
    const started = ok(await w.call('submissions.create', 'sam', { body: { typeId: 'facilities' } }), 201);
    const id = started.body.view.id as string;
    const saved = ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'v1', answers: { 'q.title': 'Fix the door' }, commit: true, expectedVersion: started.body.version } }));
    const sent = ok(await w.call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: saved.body.version } }));
    expect(sent.body.reference).toMatch(/^FAC-\d{4}-0001$/);
    const entry = (await w.call('admin.types.list', 'ada')).body.items.find((t: { id: string }) => t.id === 'facilities');
    expect(entry.codeLocked).toBe(true);
    expect((await w.call('admin.types.update', 'ada', { params: { typeId: 'facilities' }, body: { expectedVersion: entry.version, referencePrefix: 'FCL' } })).status).toBe(409);
  });

  it('discard resets only the draft; versions and the catalog stay', async () => {
    ok(await edit('innovation', 'ada', await revisionOf('innovation'), help('Why we ask: temp.')));
    const d = ok(await w.call('admin.draft.discard', 'ada', { params: { typeId: 'innovation' } }));
    expect(d.body.draft).toMatchObject({ dirty: false, basedOnVersion: 2 });
    expect(await w.rt.deps.definitions.listVersions('innovation')).toEqual([2, 1]);
  });
});
