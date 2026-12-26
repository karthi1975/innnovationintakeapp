// Moving a request to a version that has no longer the stage it goes back to. The person who is asked for more must always be able to answer.
import { beforeEach, describe, expect, it } from 'vitest';
import type { Definition } from '@intake/shared/definitions/types';
import { makeWorld, ok, submitRequest, transition, versionOf, type World } from '../workspace/world.ts';
import { syntheticAnswers } from '../../src/local/seed/scenarios/synthetic.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

/** Publishes the next version with a stage under another id, everywhere the workflow names it. */
async function renameStage(from: string, to: string): Promise<number> {
  const def = structuredClone((await w.rt.deps.definitions.getPublished('innovation'))!);
  def.workflow = JSON.parse(JSON.stringify(def.workflow).replaceAll(`"${from}"`, `"${to}"`)) as Definition['workflow'];
  return w.rt.deps.definitionStore.publish('innovation', def, def.version, 'renamed', 'system:test');
}
/** Sam's request, sent back with a question from triage. */
async function askedForMore(): Promise<string> {
  const { id } = await submitRequest(w);
  ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'Which unit is this for?' }));
  return id;
}
const reply = async (id: string) => {
  ok(
    await w.call('submissions.saveAnswers', 'sam', {
      params: { id },
      body: { viewId: 'infoResponse', answers: syntheticAnswers(w.def, 'infoResponse', {}, []), expectedVersion: await versionOf(w, id) },
    }),
  );
  return transition(w, id, 'sam', 'respondInfo');
};
const upgrade = async (id: string, toVersion: number) =>
  w.call('admin.submissions.upgrade', 'ada', { params: { id }, body: { toVersion, reason: 'Use the new form.', expectedVersion: await versionOf(w, id) } });

describe('moving a request that is to go back to an earlier stage', () => {
  it('is refused when the version has no such stage, says why, writes nothing, and the requester can still answer', async () => {
    const id = await askedForMore();
    const before = await versionOf(w, id);
    const r = await upgrade(id, await renameStage('triage', 'firstLook'));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(r.body.error.blockedBy[0]).toContain('"triage"');
    expect(await versionOf(w, id)).toBe(before);
    expect(ok(await reply(id)).body).toBeDefined();
    expect((await w.rt.deps.submissionReader.load(id))!.stage).toBe('triage');
  });

  it('is allowed when nothing in the current stage goes back, whatever the stage before was called', async () => {
    const { id } = await submitRequest(w); // in triage, from draft
    const v2 = await renameStage('draft', 'start');
    ok(await upgrade(id, v2));
    ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'Which unit?' }));
    ok(await reply(id));
  });

  it('a request that was moved before this was checked gets a plain refusal, stays as it is, and can be moved back', async () => {
    const id = await askedForMore();
    const v2 = await renameStage('triage', 'firstLook');
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    await w.rt.deps.submissionWriter.commit({ ...stored, definitionVersion: v2 }, stored.version, []);
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).status).toBe(200);
    const r = await reply(id);
    expect(r.status).toBe(409);
    expect(r.body.error.blockedBy[0]).toContain('administrator');
    expect((await w.rt.deps.submissionReader.load(id))!.stage).toBe('moreInfo');
    ok(await upgrade(id, 1));
    ok(await transition(w, id, 'sam', 'respondInfo'));
    expect((await w.rt.deps.submissionReader.load(id))!.stage).toBe('triage');
  });
});
