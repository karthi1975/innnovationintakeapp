import { beforeEach, describe, expect, it } from 'vitest';
import { makeAdminWorld, ok, type AdminWorld } from './world.ts';

let w: AdminWorld;
beforeEach(async () => {
  w = await makeAdminWorld();
});

describe('request types', () => {
  it('an admin lists the catalog with its version, lock state and unpublished changes', async () => {
    const r = ok(await w.call('admin.types.list', 'ada'));
    expect(r.body.items.map((t: { id: string }) => t.id)).toEqual(['innovation', 'security', 'compliance', 'legal', 'architecture', 'edw', 'applications', 'ai', 'projectManagement']);
    expect(r.body.items[0]).toMatchObject({ id: 'innovation', publishedVersion: 1, codeLocked: false, hasUnpublishedChanges: false });
  });

  it('creates a type (D-30): stored upper case, listed, not startable until published', async () => {
    const r = ok(await w.call('admin.types.create', 'ada', { body: { id: 'facilities', label: 'Facilities', description: 'Requests to Facilities.', referencePrefix: 'fac' } }), 201);
    expect(r.body).toMatchObject({ id: 'facilities', referencePrefix: 'FAC', publishedVersion: null, order: 10, codeLocked: false });
    const types = ok(await w.call('types.list', 'sam')).body.items;
    expect(types.find((t: { id: string }) => t.id === 'facilities')).toMatchObject({ startable: false });
    const start = await w.call('submissions.create', 'sam', { body: { typeId: 'facilities' } });
    expect(start.status).toBe(409);
    expect(start.body.error.code).toBe('TYPE_NOT_AVAILABLE');
  });

  it('refuses a code that is not 2 to 4 letters (400), a bad id (400), and a taken id or code (409)', async () => {
    const good = { id: 'facilities', label: 'Facilities', description: 'd', referencePrefix: 'FAC' };
    for (const referencePrefix of ['F', 'FACIL', 'F1C', 'F C', '']) {
      const r = await w.call('admin.types.create', 'ada', { body: { ...good, referencePrefix } });
      expect(r.status, referencePrefix).toBe(400);
      expect(r.body.error.fieldErrors.referencePrefix.length).toBeGreaterThan(0);
    }
    expect((await w.call('admin.types.create', 'ada', { body: { ...good, id: 'Bad Id' } })).status).toBe(400);
    ok(await w.call('admin.types.create', 'ada', { body: good }), 201);
    expect((await w.call('admin.types.create', 'ada', { body: good })).status).toBe(409);
    const sameCode = await w.call('admin.types.create', 'ada', { body: { ...good, id: 'other', referencePrefix: 'inn' } });
    expect(sameCode.status).toBe(409);
    expect(sameCode.body.error.message).toContain('Innovation');
  });

  it('updates label and description with the catalog version; a stale version is 409', async () => {
    // Legal is published on seed, so its catalog entry is already past version 1.
    const current = (await w.rt.deps.definitions.getCatalogEntry('legal'))!.version;
    const t = ok(await w.call('admin.types.update', 'ada', { params: { typeId: 'legal' }, body: { expectedVersion: current, label: 'Legal request', description: 'New text.' } }));
    expect(t.body).toMatchObject({ label: 'Legal request', version: current + 1 });
    const stale = await w.call('admin.types.update', 'ada', { params: { typeId: 'legal' }, body: { expectedVersion: current, label: 'x' } });
    expect(stale.status).toBe(409);
    expect(stale.body.error.currentVersion).toBe(current + 1);
    expect((await w.call('admin.types.update', 'ada', { params: { typeId: 'nope' }, body: { expectedVersion: 1, label: 'x' } })).status).toBe(404);
  });
});
