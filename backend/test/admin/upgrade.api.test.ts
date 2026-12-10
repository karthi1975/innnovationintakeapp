// D-28 exception path: an Admin moves one request to another published definition version, with a reason.
import { beforeEach, describe, expect, it } from 'vitest';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import { moveToDefinitionVersion } from '../../src/usecases/admin/index.ts';
import { ROUND1_COMPLETE } from '../helpers/api.ts';
import { makeAdminWorld, ok, PEOPLE_ADMIN, type AdminWorld } from './world.ts';

let w: AdminWorld;
beforeEach(async () => {
  w = await makeAdminWorld();
});

const edit = (baseRevision: number, e: DefinitionEdit) => w.call('admin.draft.edit', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision, edit: e } });
const versionOf = async (id: string): Promise<number> => (await w.rt.deps.submissionReader.load(id))!.version;
const upgrade = (id: string, who: string | undefined, body: Record<string, unknown>) => w.call('admin.submissions.upgrade', who, { params: { id }, body });

/** Publishes version 2: `basics.beneficiaries` is gone, the title help is reworded. Returns nothing; version 2 then exists. */
async function publishV2(): Promise<void> {
  ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201);
  let rev = 1;
  for (const e of [
    { op: 'viewRemoveQuestion', viewId: 'round1', questionId: 'basics.beneficiaries' },
    { op: 'remove', collection: 'question', id: 'basics.beneficiaries' },
    { op: 'update', collection: 'question', id: 'basics.title', set: { help: 'Why we ask: the headline.' } },
  ] as DefinitionEdit[]) rev = ok(await edit(rev, e)).body.draft.revision;
  ok(await w.call('admin.draft.publish', 'ada', { params: { typeId: 'innovation' }, body: { baseRevision: rev, notes: 'v2', acknowledgeWarnings: true } }));
}

async function draftRequest(): Promise<string> {
  const id = ok(await w.call('submissions.create', 'sam', { body: { typeId: 'innovation' } }), 201).body.view.id as string;
  ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: ROUND1_COMPLETE, expectedVersion: 1 } }));
  return id;
}

describe('POST /api/admin/submissions/{id}/definition-upgrade (D-28)', () => {
  it('moves a request to a later published version: version +1, answers kept by id, the unmatched one retired, one staff history event', async () => {
    const id = await draftRequest();
    await publishV2();
    const before = await versionOf(id);
    const r = ok(await upgrade(id, 'ada', { toVersion: 2, reason: 'Needs the reworded form.', expectedVersion: before }));
    expect(r.body).toMatchObject({ version: before + 1, fromVersion: 1, toVersion: 2, retiredQuestionIds: ['basics.beneficiaries'] });
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.definitionVersion).toBe(2);
    expect(stored.answers['basics.title']).toBe(ROUND1_COMPLETE['basics.title']);
    expect(stored.answers['basics.beneficiaries']).toBeUndefined();
    expect(stored.extra['retiredAnswers']).toEqual({ 'basics.beneficiaries': ROUND1_COMPLETE['basics.beneficiaries'] });
    const events = (await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'definitionUpgraded');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ visibility: 'staff', reason: 'Needs the reworded form.', actor: { name: 'Ada Park' }, detail: { fromVersion: 1, toVersion: 2 } });
    expect((await w.rt.deps.submissionReader.history(id, { staff: false })).items.some((e) => e.action === 'definitionUpgraded')).toBe(false);
    // The submitter now reads version 2.
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.definitionVersion).toBe(2);
    // And back: an admin may also move it to an earlier published version (the retired answer is not restored).
    ok(await upgrade(id, 'ada', { toVersion: 1, reason: 'Back again.', expectedVersion: await versionOf(id) }));
    expect((await w.rt.deps.submissionReader.load(id))!.definitionVersion).toBe(1);
  });

  it('is admin only (401 / 403 for a BA, a submitter, a reviewer), needs a reason (409 REASON_REQUIRED), and writes nothing on a refusal', async () => {
    const id = await draftRequest();
    await publishV2();
    const v = await versionOf(id);
    const body = { toVersion: 2, reason: 'Because.', expectedVersion: v };
    expect((await upgrade(id, undefined, body)).status).toBe(401);
    for (const who of ['bea', 'sam', 'dana']) expect((await upgrade(id, who, body)).status, who).toBe(403);
    const blank = await upgrade(id, 'ada', { ...body, reason: '   ' });
    expect(blank.status).toBe(409);
    expect(blank.body.error.code).toBe('REASON_REQUIRED');
    expect(await versionOf(id)).toBe(v);
    expect((await w.rt.deps.submissionReader.load(id))!.definitionVersion).toBe(1);
  });

  it('refuses: stale version 409 CONFLICT, an unpublished or unknown version 404, the same version 409, an unknown request 404', async () => {
    const id = await draftRequest();
    await publishV2();
    const v = await versionOf(id);
    const stale = await upgrade(id, 'ada', { toVersion: 2, reason: 'r', expectedVersion: v - 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: v });
    expect((await upgrade(id, 'ada', { toVersion: 9, reason: 'r', expectedVersion: v })).status).toBe(404);
    const same = await upgrade(id, 'ada', { toVersion: 1, reason: 'r', expectedVersion: v });
    expect(same.status).toBe(409);
    expect(same.body.error.code).toBe('REQUIREMENT_UNMET');
    expect((await upgrade('NOPE', 'ada', { toVersion: 2, reason: 'r', expectedVersion: 1 })).status).toBe(404);
    expect(await versionOf(id)).toBe(v);
  });

  it('a draft of another version of the same type is not a target: only published versions count (a draft is not version 2)', async () => {
    const id = await draftRequest();
    ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201);
    expect((await upgrade(id, 'ada', { toVersion: 2, reason: 'r', expectedVersion: await versionOf(id) })).status).toBe(404);
  });

  describe('against a target version the test builds directly (stage missing, answers invalid)', () => {
    const asUseCase = async (id: string, patch: (d: Definition) => void) => {
      const real = (await w.rt.deps.definitions.getPublished('innovation', 1))!;
      const v2 = structuredClone(real);
      v2.version = 2;
      patch(v2);
      const definitions = {
        ...w.rt.deps.definitions,
        listVersions: async () => [1, 2],
        getPublished: async (t: string, v?: number) => (v === 2 ? v2 : w.rt.deps.definitions.getPublished(t, v)),
      };
      return moveToDefinitionVersion({ ...w.rt.deps, definitions }, PEOPLE_ADMIN['ada']!, id, { toVersion: 2, reason: 'r', expectedVersion: await versionOf(id) });
    };

    it('the current stage must exist in the target: 409 REQUIREMENT_UNMET, nothing written', async () => {
      const id = await draftRequest();
      const v = await versionOf(id);
      await expect(asUseCase(id, (d) => void (d.workflow.stages = d.workflow.stages.filter((s) => s.id !== 'draft')))).rejects.toMatchObject({ code: 'REQUIREMENT_UNMET', extras: { blockedBy: [expect.stringContaining('stage "draft"')] } });
      expect(await versionOf(id)).toBe(v);
    });

    it('stored answers that would be invalid in the target are refused with the list of problems (422), nothing written', async () => {
      const id = await draftRequest();
      const v = await versionOf(id);
      await expect(
        asUseCase(id, (d) => {
          const q = d.questions.find((x) => x.id === 'basics.usesAI')!;
          Object.assign(q, { type: 'shortText' }); // the stored `false` is no text
        }),
      ).rejects.toMatchObject({ code: 'UNPROCESSABLE', extras: { fieldErrors: { 'basics.usesAI': [expect.any(String)] }, blockedBy: [expect.stringContaining('artificial intelligence')] } });
      expect(await versionOf(id)).toBe(v);
      expect((await w.rt.deps.submissionReader.load(id))!.definitionVersion).toBe(1);
    });
  });
});
