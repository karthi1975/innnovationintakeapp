// M2 (QA ai-routing-adds): "a hidden answer never routes", end to end through the use-cases the routes call. A request saved with
// personal information Yes and an outside party Yes, then changed to nonpublic data No, routes none of Data, Security, Compliance or Legal
// from them. The save refuses to keep a hidden answer SENT to it; a hidden answer stored while it was shown stays stored (so that going
// back to Yes does not lose what was typed) and the rules ignore it. Both halves are tested. Made-up answers; no AI call.
import { describe, expect, it } from 'vitest';
import { buildTestDeps } from '../helpers/deps.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { E1_FINISH_ANSWERS, frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { getSubmission, runTransition, saveAnswers } from '../../src/usecases/submissions/index.ts';

const sam = (() => {
  const p = PERSONAS.find((x) => x.id === 'sam-ortiz')!;
  return { ...p.auth, roles: [...p.auth.roles] };
})();

const ROUTES_NOTHING = {
  ...E1_FINISH_ANSWERS,
  'strat.problem': 'Plain request about a shared room calendar.',
  'route.existingService': 'yes',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.application': 'no',
  'route.nonPublicData': 'yes',
  'basics.involvesPHI': 'yes',
  'route.outsideParty': 'yes',
};

describe('a hidden answer never routes (end to end)', () => {
  it('personal information Yes and outside party Yes, then nonpublic data No: the stored hidden answers route nothing (Data, Security, Compliance and Legal are not routed)', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
    const id = (await rt.deps.submissionReader.listByUser(sam.oid, { limit: 100 })).items.find((i) => i.title === frontDoorExample('E1').title)!.id;
    let version = (await rt.deps.submissionReader.load(id))!.version;
    version = (await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: ROUTES_NOTHING as never, expectedVersion: version })).version;
    let stored = (await rt.deps.submissionReader.load(id))!;
    expect(stored.answers['basics.involvesPHI'], 'visible: stored while nonpublic data is Yes').toBe('yes');
    expect(stored.answers['route.outsideParty']).toBe('yes');

    // The requester changes the parent answer to No: the two follow-ups are no longer shown.
    version = (await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: { 'route.nonPublicData': 'no' } as never, expectedVersion: version })).version;
    stored = (await rt.deps.submissionReader.load(id))!;
    // They are still stored, hidden: the guard in the rules is what keeps them from routing.
    expect(stored.answers['basics.involvesPHI']).toBe('yes');
    expect(stored.answers['route.outsideParty']).toBe('yes');
    expect(stored.answers['route.nonPublicData']).toBe('no');

    // Sending routes by the answers that remain: none of the four domains the hidden answers would have routed.
    await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: version });
    const sent = (await rt.deps.submissionReader.load(id))!;
    const routing = sent.extra['routing'] as { results: { domain: string; final: boolean | null }[] };
    const routed = routing.results.filter((r) => r.final === true).map((r) => r.domain);
    for (const d of ['data', 'security', 'compliance', 'legal']) expect(routed, d).not.toContain(d);
    const view = await getSubmission(rt.deps, sam, id);
    expect(view.audience).toBe('submitter');
    if (view.audience === 'submitter') for (const d of ['data', 'security', 'compliance', 'legal']) expect(view.view.routing.find((r) => r.domain === d)?.routed ?? false, d).toBe(false);
  });

  it('hidden answers sent in the same save as nonpublic data No are not stored, and route nothing', async () => {
    const rt = await buildTestDeps({ bootstrap: false });
    await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
    const id = (await rt.deps.submissionReader.listByUser(sam.oid, { limit: 100 })).items.find((i) => i.title === frontDoorExample('E1').title)!.id;
    const version = (await rt.deps.submissionReader.load(id))!.version;
    const saved = await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: { ...ROUTES_NOTHING, 'route.nonPublicData': 'no' } as never, expectedVersion: version });
    const stored = (await rt.deps.submissionReader.load(id))!;
    expect(stored.answers).not.toHaveProperty('basics.involvesPHI');
    expect(stored.answers).not.toHaveProperty('route.outsideParty');
    await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: saved.version });
    const routing = (await rt.deps.submissionReader.load(id))!.extra['routing'] as { results: { domain: string; final: boolean | null }[] };
    const routed = routing.results.filter((r) => r.final === true).map((r) => r.domain);
    for (const d of ['data', 'security', 'compliance', 'legal']) expect(routed, d).not.toContain(d);
  });
});
