// D-90 and D-91: the four governance outcomes, each recorded on a seeded sample of its own as the intake coordinator (bea-lin), through the real
// use-cases (save the decision form, then `recordDecision`), and each read back by the request's owner in the owner's own words.
// E7, E8 and E9 wait in governance; E4 has every routed domain signed and is sent to governance first. Front-door seed, in-memory table, no AI.
import { describe, expect, it } from 'vitest';
import type { AuthContext } from '@intake/shared/ports/models';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample, type ExampleKey } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { getSubmission, runTransition, saveAnswers, toWorkflowSubmission } from '../../src/usecases/submissions/index.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';

const people: Record<string, AuthContext> = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
const bea = people['bea-lin']!;

/** One outcome for each sample, and the words its owner reads for it (the labels of `gov.decision`). */
const PLAN: readonly { key: ExampleKey; outcome: 'approved' | 'declined' | 'deferred' | 'furtherInvestigation'; label: string }[] = [
  { key: 'E7', outcome: 'declined', label: 'Declined' },
  { key: 'E8', outcome: 'deferred', label: 'Deferred' },
  { key: 'E9', outcome: 'furtherInvestigation', label: 'Needs further investigation' },
  { key: 'E4', outcome: 'approved', label: 'Approved' },
];

async function world() {
  const rt = await buildTestDeps({ bootstrap: false, people });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  const idOf = async (key: ExampleKey): Promise<string> => {
    const spec = frontDoorExample(key);
    const page = await rt.deps.submissionReader.listByUser(people[spec.owner]!.oid, { limit: 100 });
    return page.items.find((i) => i.title === spec.title)!.id;
  };
  const load = async (id: string) => (await rt.deps.submissionReader.load(id))!;
  return { rt, deps: rt.deps, idOf, load };
}

describe('the four governance outcomes on the seeded samples (D-90, D-91)', () => {
  it('records a different outcome on each of E7, E8, E9 and E4 (after Send to governance) as bea-lin; each ends Decided and each owner reads the right outcome', async () => {
    const { deps, idOf, load } = await world();
    const call = apiFor(deps);

    // Before: E7, E8 and E9 wait in governance with no decision; E4 is still in domain review, every routed domain signed.
    for (const key of ['E7', 'E8', 'E9'] as const) expect((await load(await idOf(key))).stage, key).toBe('governance');
    const e4Before = await load(await idOf('E4'));
    expect(e4Before.stage).toBe('domainReview');
    expect(e4Before.domainReviews.every((r) => r.status === 'signedOff')).toBe(true);

    // E4 goes to governance first, as the coordinator does it on the Governance page.
    await runTransition(deps, bea, e4Before.id, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: e4Before.version });
    expect((await load(e4Before.id)).stage).toBe('governance');

    const seen: string[] = [];
    for (const { key, outcome, label } of PLAN) {
      const spec = frontDoorExample(key);
      const id = await idOf(key);
      const before = await load(id);
      expect(before.stage, key).toBe('governance');
      expect(before.answers['gov.decision'], key).toBeUndefined();

      // The Governance page saves the three answers of the decision form, then records.
      const saved = await saveAnswers(deps, bea, id, { viewId: 'governanceDecision', answers: { 'gov.body': 'eac', 'gov.decision': outcome, 'gov.date': '2026-12-23' }, commit: true, expectedVersion: before.version });
      const recorded = await runTransition(deps, bea, id, { transitionId: 'recordDecision', expectedVersion: saved.version });
      expect(recorded, key).toMatchObject({ fromStage: 'governance', toStage: 'decided' });
      const after = await load(id);
      expect(after.stage, key).toBe('decided');
      expect(after.answers['gov.decision'], key).toBe(outcome);
      // Recording closes the reviews and keeps every sign-off.
      expect(toWorkflowSubmission(after, []).domainReviews.every((r) => r.status === 'signedOff' && r.closedAt !== undefined), key).toBe(true);

      // The owner reads the outcome in words: the request page's "The decision" rows come from `view.decision`.
      const owner = people[spec.owner]!;
      const read = await getSubmission(deps, owner, id);
      expect(read.audience, key).toBe('submitter');
      if (read.audience !== 'submitter') throw new Error('expected the requester view');
      expect(read.view.stage, key).toMatchObject({ id: 'decided', label: 'Decided' });
      const field = read.view.decision!.fields.find((f) => f.id === 'gov.decision')!;
      expect(field.label, key).toBe('What was the decision?');
      expect(field.options!.find((o) => o.id === read.view.decision!.answers['gov.decision'])!.label, key).toBe(label);
      expect(read.view.decision!.fields.map((f) => f.label), key).toEqual(['Which governance body decided?', 'What was the decision?', 'When was the decision made?']);
      seen.push(label);

      // The same through the route the browser calls, and on the owner's list of requests.
      const viaApi = await call('submissions.get', spec.owner, { params: { id } });
      expect(viaApi.status, key).toBe(200);
      expect(viaApi.body.view.decision.answers['gov.decision'], key).toBe(outcome);
      const mine = await call('submissions.listMine', spec.owner, { query: { scope: 'mine' } });
      expect(mine.body.items.find((i: { id: string }) => i.id === id).stage, key).toMatchObject({ id: 'decided', label: 'Decided' });
    }
    expect(seen.sort()).toEqual(['Approved', 'Declined', 'Deferred', 'Needs further investigation']);
  });

  it('a tester cannot record a decision before the request is in governance, and the other owner cannot read a decision that is not theirs', async () => {
    const { deps, idOf, load } = await world();
    const e4 = await load(await idOf('E4'));
    // E4 is still in domain review: the decision form is not open yet.
    await expect(runTransition(deps, bea, e4.id, { transitionId: 'recordDecision', expectedVersion: e4.version })).rejects.toMatchObject({ code: 'WRONG_STAGE' });
    // E8 belongs to sam-ortiz: jamie-doe cannot read it.
    const e8 = await idOf('E8');
    await expect(getSubmission(deps, people['jamie-doe']!, e8)).rejects.toBeDefined();
  });
});
