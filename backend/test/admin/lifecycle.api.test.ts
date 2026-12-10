import { beforeEach, describe, expect, it } from 'vitest';
import { ROUND1_COMPLETE } from '../helpers/api.ts';
import { buildMinimalType, makeAdminWorld, ok, type AdminWorld } from './world.ts';

let w: AdminWorld;
beforeEach(async () => {
  w = await makeAdminWorld();
});

const submitInnovation = async (who = 'sam'): Promise<string> => {
  const created = ok(await w.call('submissions.create', who, { body: { typeId: 'innovation' } }), 201);
  const { id, version } = created.body.view ? { id: created.body.view.id, version: created.body.version } : { id: created.body.id, version: created.body.version };
  const saved = ok(await w.call('submissions.saveAnswers', who, { params: { id }, body: { viewId: 'round1', answers: ROUND1_COMPLETE, commit: true, expectedVersion: version } }));
  const sub = ok(await w.call('submissions.transition', who, { params: { id }, body: { transitionId: 'submit', expectedVersion: saved.body.version } }));
  return sub.body.reference as string;
};

describe('the code of a request type is fixed after its first request (D-50)', () => {
  it('can change before any request; after the first submitted request a change is refused with 409', async () => {
    const v0 = (await w.call('admin.types.list', 'ada')).body.items[0].version;
    const t = ok(await w.call('admin.types.update', 'ada', { params: { typeId: 'innovation' }, body: { expectedVersion: v0, referencePrefix: 'IDEA' } }));
    expect(t.body).toMatchObject({ referencePrefix: 'IDEA', codeLocked: false, version: v0 + 1 });
    ok(await w.call('admin.types.update', 'ada', { params: { typeId: 'innovation' }, body: { expectedVersion: v0 + 1, referencePrefix: 'INN' } }));

    // A started draft is not yet a request: the code stays open.
    ok(await w.call('submissions.create', 'jamie', { body: { typeId: 'innovation' } }), 201);
    expect((await w.call('admin.types.list', 'ada')).body.items[0].codeLocked).toBe(false);

    const reference = await submitInnovation();
    expect(reference).toMatch(/^INN-\d{4}-0001$/);
    const entry = (await w.call('admin.types.list', 'ada')).body.items[0];
    expect(entry).toMatchObject({ codeLocked: true });
    expect(typeof entry.firstRequestAt).toBe('string');

    const refused = await w.call('admin.types.update', 'ada', { params: { typeId: 'innovation' }, body: { expectedVersion: entry.version, referencePrefix: 'IDEA' } });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain('fixed');
    // Saying the same code again, and changing other fields, still works.
    ok(await w.call('admin.types.update', 'ada', { params: { typeId: 'innovation' }, body: { expectedVersion: entry.version, referencePrefix: 'inn', label: 'Innovation ideas' } }));
    expect((await w.call('admin.types.list', 'ada')).body.items[0]).toMatchObject({ label: 'Innovation ideas', referencePrefix: 'INN' });
  });

  it('a second submitted request keeps the first mark', async () => {
    await submitInnovation('sam');
    const first = (await w.call('admin.types.list', 'ada')).body.items[0].firstRequestAt;
    await submitInnovation('jamie');
    expect((await w.call('admin.types.list', 'ada')).body.items[0].firstRequestAt).toBe(first);
  });
});

void buildMinimalType;
