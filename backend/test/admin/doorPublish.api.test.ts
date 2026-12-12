// Publishing a change that touches only IT-domain items (door requirements): the server's diff and its
// "nothing to publish" check must see it (ARCH-door-requirements 6), over the HTTP-level handlers.
import { beforeEach, describe, expect, it } from 'vitest';
import { makeAdminWorld, ok, type AdminWorld } from './world.ts';

let w: AdminWorld;
beforeEach(async () => {
  w = await makeAdminWorld();
});

const edit = (baseRevision: number, e: unknown) => w.call('admin.draft.edit', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision, edit: e } });
const publish = (baseRevision: number) => w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision, acknowledgeWarnings: true } });

describe('door-only edits are changes', () => {
  it('imports an item as a door and publishes it; then changes only one requirement\'s settings and publishes again', async () => {
    const imported = ok(await w.call('admin.draft.importLibrary', 'ada', { params: { typeId: 'innovation' }, body: { itemId: 'security.irq', target: { kind: 'door' } } }));
    const diff1 = ok(await w.call('admin.draft.diff', 'ada', { params: { typeId: 'innovation' } })).body.diff;
    expect(diff1.isEmpty).toBe(false);
    expect(diff1.entries.some((e: { kind: string; change: string; id: string }) => e.kind === 'doorRequirement' && e.change === 'added' && e.id === 'security.irq')).toBe(true);
    const first = ok(await publish(imported.body.draft.revision));
    expect(first.body.version).toBe(2);
    expect(first.body.diffCounts.added).toBeGreaterThan(0);

    // Nothing changed since: still refused.
    const again = await publish(first.body.draft.revision);
    expect(again.status).toBe(409);
    expect(again.body.error.message).toContain('no changes');

    // New draft: only the requirement's settings change.
    const def = first.body.draft.definition;
    const before = def.doorRequirements.find((r: { id: string }) => r.id === 'security.irq');
    const settings = { ...before.settings, submitterSees: 'status' };
    const edited = ok(await edit(first.body.draft.revision, { op: 'update', collection: 'doorRequirement', id: 'security.irq', set: { settings } }));
    const diff2 = ok(await w.call('admin.draft.diff', 'ada', { params: { typeId: 'innovation' } })).body.diff;
    expect(diff2.entries).toHaveLength(1);
    expect(diff2.entries[0]).toMatchObject({ kind: 'doorRequirement', change: 'changed', id: 'security.irq' });
    const second = ok(await publish(edited.body.draft.revision));
    expect(second.body.version).toBe(3);
    expect(second.body.diffCounts).toEqual({ added: 0, removed: 0, changed: 1 });

    const detail = ok(await w.call('admin.versions.get', 'ada', { params: { typeId: 'innovation', version: '3' } }));
    expect(detail.body.diff.entries).toHaveLength(1);
    expect(detail.body.diff.entries[0]).toMatchObject({ kind: 'doorRequirement', change: 'changed', id: 'security.irq' });
    expect(detail.body.diff.entries[0].fields.map((f: { field: string }) => f.field)).toEqual(['settings']);
  });
});

describe('what a submitter is sent of the IT-domain requirements', () => {
  const contact = { name: 'Example Intake Desk', email: 'door-contact@example.org' };
  const publishActive = async (settings: Record<string, unknown>) => {
    const imported = ok(await w.call('admin.draft.importLibrary', 'ada', { params: { typeId: 'innovation' }, body: { itemId: 'security.irq', target: { kind: 'door' } } }));
    const stage = imported.body.draft.definition.workflow.stages.find((s: { kind: string }) => s.kind !== 'draft' && s.kind !== 'terminal').id as string;
    const edited = ok(
      await edit(imported.body.draft.revision, {
        op: 'update',
        collection: 'doorRequirement',
        id: 'security.irq',
        set: { status: 'active', contact, ownerContact: contact, settings: { openIn: [stage], blocks: { signOff: false, transitionIds: [] }, appliesWhen: 'always', responsible: ['ba'], submitterSees: 'nothing', ...settings } },
      }),
    );
    const done = ok(await publish(edited.body.draft.revision));
    return done.body.version as number;
  };
  const asSam = async (version: number) => ok(await w.call('types.getDefinition', 'sam', { params: { typeId: 'innovation', version: String(version) } })).body;

  it('nothing at all when submitterSees is nothing and they are not responsible; the seeded version 1 is unchanged', async () => {
    const v1 = await asSam(1);
    expect(Object.keys(v1.definition).sort()).toEqual(['questions', 'sections', 'stages', 'typeId', 'version', 'views']);
    const v = await publishActive({});
    const body = await asSam(v);
    expect(body.audience).toBe('submitter');
    expect(body.definition).not.toHaveProperty('doorRequirements');
    expect(JSON.stringify(body)).not.toContain('door-contact@example.org');
  });

  it('the requirement, with its contacts and without traceability, when they are responsible', async () => {
    const v = await publishActive({ responsible: ['submitter'] });
    const def = (await asSam(v)).definition;
    expect(def.doorRequirements.map((r: { id: string }) => r.id)).toEqual(['security.irq']);
    expect(def.doorRequirements[0]).toMatchObject({ kind: 'externalForm', ownerContact: contact });
    expect(def.doorRequirements[0]).not.toHaveProperty('source');
    expect(def.doorRequirements[0]).not.toHaveProperty('openQuestions');
    expect(def).not.toHaveProperty('doorProfiles');
  });

  it('the requirement when submitterSees allows content', async () => {
    const v = await publishActive({ submitterSees: 'statusAndContent' });
    expect((await asSam(v)).definition.doorRequirements.map((r: { id: string }) => r.id)).toEqual(['security.irq']);
  });
});
