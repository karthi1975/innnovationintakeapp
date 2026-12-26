// The steps a save answers with are the steps the request itself offers, also for a type with door requirements that block a step.
import { describe, expect, it } from 'vitest';
import type { TransitionAction } from '@intake/shared/api/submissions';
import { mkDef, reqSettings, secQuestions } from '@intake/shared/engine/workflow/doorsFixture';
import { makeDoorRequest, PEOPLE_DOORS, TYPE_ID } from '../contracts/doors.world.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { ok } from '../workspace/world.ts';

async function world() {
  const rt = await buildTestDeps({ people: PEOPLE_DOORS });
  const base = mkDef([
    { ...secQuestions(), settings: reqSettings({ responsible: ['reviewer', 'ba'], openIn: ['domainReview'], blocks: { signOff: false, transitionIds: ['toGovernance'] } }) },
  ]);
  // The analyst may still correct a round 3 answer while the domains review.
  const stages = base.workflow.stages.map((s) => (s.id === 'domainReview' ? { ...s, editable: [{ viewId: 'round3', roles: ['ba' as const] }] } : s));
  const def = { ...base, typeId: TYPE_ID, workflow: { ...base.workflow, stages } };
  await rt.deps.definitionStore.putCatalogEntry(
    { id: TYPE_ID, label: 'Door test', description: 'Test type.', referencePrefix: 'DT', order: 99, publishedVersion: null, version: 1 },
    null,
  );
  await rt.deps.definitionStore.publish(TYPE_ID, def, null, 'Test.', 'system:test');
  const { id } = await makeDoorRequest(rt);
  return { call: apiFor(rt.deps), id };
}

describe('the steps in the answer to a save', () => {
  it('say that a door requirement blocks a step, after a change and after a save that changes nothing', async () => {
    const w = await world();
    const before = ok(await w.call('submissions.get', 'bea', { params: { id: w.id } })).body as { version: number };
    const save = (expectedVersion: number) =>
      w.call('submissions.saveAnswers', 'bea', { params: { id: w.id }, body: { viewId: 'round3', answers: { ['r3.note']: 'Corrected.' }, expectedVersion } });
    const changed = ok(await save(before.version)).body as { version: number; actions: TransitionAction[] };
    const now = ok(await w.call('submissions.get', 'bea', { params: { id: w.id } })).body as { version: number; actions: TransitionAction[] };
    expect(JSON.stringify(now.actions.find((a) => a.transitionId === 'toGovernance')!.reasons)).toContain('Security questions');
    expect(changed.actions).toEqual(now.actions);
    const same = ok(await save(now.version)).body as { version: number; actions: TransitionAction[] };
    expect(same.version).toBe(now.version);
    expect(same.actions).toEqual(now.actions);
  });
});
