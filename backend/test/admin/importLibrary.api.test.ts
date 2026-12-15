// D13: import an instrument-library item into a type's draft (ADR-D11), over the HTTP-level handlers.
import { beforeEach, describe, expect, it } from 'vitest';
import { minimalEdits, makeAdminWorld, ok, type AdminWorld } from './world.ts';

let w: AdminWorld;
beforeEach(async () => {
  w = await makeAdminWorld();
});

const importItem = (typeId: string, who: string | undefined, body: unknown) => w.call('admin.draft.importLibrary', who, { params: { typeId }, body });
// A request type that is not published (the eight domain types are published on seed), built the same way an admin would.
const NEW_TYPE = 'facilities';
const buildEdw = async (): Promise<number> => {
  ok(await w.call('admin.types.create', 'ada', { body: { id: NEW_TYPE, label: 'Facilities', description: 'Requests to Facilities.', referencePrefix: 'FAC' } }), 201);
  let revision = 0;
  for (const edit of minimalEdits()) revision = ok(await w.call('admin.draft.edit', 'ada', { params: { typeId: NEW_TYPE }, body: { baseRevision: revision, edit } })).body.draft.revision;
  return revision;
};

describe('import as a view (a new request type)', () => {
  it('request questions in the named view, no door requirement; after publish the type is startable and a submitter sees the questions', async () => {
    await buildEdw();
    const r = ok(await importItem(NEW_TYPE, 'ada', { itemId: 'edw-intake', target: { kind: 'view', viewId: 'v1' } }));
    expect(r.body.importedItemIds).toEqual(['door-shared', 'edw-intake']);
    const def = r.body.draft.definition;
    expect(def.doorRequirements ?? []).toEqual([]);
    expect(def.views.find((v: { id: string }) => v.id === 'doorEdwIntake')).toBeUndefined();
    const edwQuestions = def.questions.filter((q: { id: string }) => q.id.startsWith('door.'));
    expect(edwQuestions).toHaveLength(16);
    expect(edwQuestions.every((q: { scope: string }) => q.scope === 'request')).toBe(true);
    expect(def.views.find((v: { id: string }) => v.id === 'v1').questionIds).toEqual(expect.arrayContaining(['door.inScope', 'door.needsData', 'door.retainForRetirement']));
    expect(r.body.lint.errors).toEqual([]);
    expect(r.body.entities).toContain('question:door.needsData');
    for (const e of r.body.entities as string[]) expect(r.body.draft.entityRevs[e].rev).toBe(r.body.draft.revision);

    expect((await w.call('submissions.create', 'sam', { body: { typeId: NEW_TYPE } })).status).toBe(409);
    ok(await w.call('admin.draft.publish', 'ada', { params: { typeId: NEW_TYPE }, body: { baseRevision: r.body.draft.revision, acknowledgeWarnings: true } }));
    const created = ok(await w.call('submissions.create', 'sam', { body: { typeId: NEW_TYPE } }), 201);
    expect(created.body.view.typeId).toBe(NEW_TYPE);
    const shown = ok(await w.call('types.getDefinition', 'sam', { params: { typeId: NEW_TYPE, version: String(created.body.definitionVersion) } }));
    const inView = shown.body.definition.views.find((v: { id: string }) => v.id === 'v1').questionIds as string[];
    const labels = inView.map((id) => shown.body.definition.questions.find((q: { id: string }) => q.id === id)?.label);
    expect(labels).toContain('Do you need data?');
  });

  it('importing it again is 409 DUPLICATE and writes nothing; an unknown view is 404; an item without questions cannot go to a view', async () => {
    const revision = await buildEdw();
    ok(await importItem(NEW_TYPE, 'ada', { itemId: 'edw-intake', target: { kind: 'view', viewId: 'v1' } }));
    const before = (await w.call('admin.draft.get', 'ada', { params: { typeId: NEW_TYPE } })).body.draft;
    const again = await importItem(NEW_TYPE, 'ada', { itemId: 'edw-intake', target: { kind: 'view', viewId: 'v1' } });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('DUPLICATE');
    expect((await w.call('admin.draft.get', 'ada', { params: { typeId: NEW_TYPE } })).body.draft.revision).toBe(before.revision);
    expect(before.revision).toBeGreaterThan(revision);
    expect((await importItem(NEW_TYPE, 'ada', { itemId: 'lbc-fields', target: { kind: 'view', viewId: 'nope' } })).status).toBe(404);
    expect((await importItem(NEW_TYPE, 'ada', { itemId: 'door-profiles', target: { kind: 'view', viewId: 'v1' } })).status).toBe(400);
  });
});

describe('import as a door (the Innovation type)', () => {
  it('edw-intake and the IRQ arrive inactive and undecided, with zero lint errors; re-import is 409', async () => {
    const a = ok(await importItem('innovation', 'ada', { itemId: 'edw-intake', target: { kind: 'door' } }));
    expect(a.body.importedItemIds).toEqual(['door-shared', 'edw-intake']);
    const b = ok(await importItem('innovation', 'ada', { itemId: 'security.irq', target: { kind: 'door' } }));
    expect(b.body.importedItemIds).toEqual(['security.irq']);
    expect(b.body.alreadyPresentItemIds).toEqual(['door-shared']);
    expect(b.body.lint.errors).toEqual([]);
    const reqs = b.body.draft.definition.doorRequirements as { id: string; status: string; settings: Record<string, unknown>; contact: unknown }[];
    expect(reqs.map((r) => r.id)).toEqual(expect.arrayContaining(['data.edwIntake', 'security.irq']));
    for (const r of reqs.filter((x) => ['data.edwIntake', 'security.irq'].includes(x.id))) {
      expect(r.status).toBe('inactive');
      expect(Object.values(r.settings)).toEqual([null, null, null, null, null]);
      expect(r.contact).toBeNull();
    }
    expect(b.body.draft.definition.questions.filter((q: { id: string }) => q.id.startsWith('door.')).every((q: { scope: string }) => q.scope === 'door')).toBe(true);
    for (const id of ['edw-intake', 'security.irq']) {
      const dup = await importItem('innovation', 'ada', { itemId: id, target: { kind: 'door' } });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('DUPLICATE');
    }
    expect((await w.call('admin.types.list', 'ada')).body.items.find((t: { id: string }) => t.id === 'innovation').publishedVersion).toBe(1);
  });

  it('lbc-fields as a view leaves out the inactive requirement; unknown item and type are 404', async () => {
    await buildEdw();
    const r = ok(await importItem(NEW_TYPE, 'ada', { itemId: 'lbc-fields', target: { kind: 'view', viewId: 'v1' } }));
    expect((r.body.draft.definition.doorRequirements ?? []).length).toBe(0);
    expect((await importItem(NEW_TYPE, 'ada', { itemId: 'nope', target: { kind: 'door' } })).status).toBe(404);
    expect((await importItem('nope', 'ada', { itemId: 'door-profiles', target: { kind: 'door' } })).status).toBe(404);
  });
});

describe('who may import', () => {
  it('401 without a person, 403 for a non-admin, 400 for a malformed body', async () => {
    const body = { itemId: 'door-profiles', target: { kind: 'door' } };
    expect((await importItem('innovation', undefined, body)).status).toBe(401);
    expect((await importItem('innovation', 'sam', body)).status).toBe(403);
    expect((await importItem('innovation', 'ada', { itemId: 'door-profiles', target: { kind: 'moon' } })).status).toBe(400);
  });
});

describe('import of the door profiles (profiles are keyed by domain)', () => {
  it('an admin imports door-profiles into the Innovation draft; each profile is added, empty of contacts, and an edit can change it', async () => {
    const r = ok(await importItem('innovation', 'ada', { itemId: 'door-profiles', target: { kind: 'door' } }));
    expect(r.body.importedItemIds).toEqual(['door-profiles']);
    const profiles = r.body.draft.definition.doorProfiles as { domain: string; contacts: unknown[] }[];
    expect(profiles.map((p) => p.domain)).toContain('data');
    expect(profiles.every((p) => p.contacts.length === 0)).toBe(true);
    expect(r.body.entities).toContain('doorProfile:data');
    const edited = ok(await w.call('admin.draft.edit', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision: r.body.draft.revision, edit: { op: 'update', collection: 'doorProfile', id: 'data', set: { guidance: 'Sample words.' } } } }));
    expect(edited.body.draft.definition.doorProfiles.find((p: { domain: string }) => p.domain === 'data').guidance).toBe('Sample words.');
  });
});
