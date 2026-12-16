// D-77 (2): the intake coordinator (and an admin) may ADD an IT domain while the request is with the IT domains, and only add.
// Real routes over the in-memory table, the front-door seed (E3: Security signed, three others waiting) and made-up data only.
import { beforeEach, describe, expect, it } from 'vitest';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { runSeed } from '../../src/local/seed/index.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { E1_FINISH_ANSWERS } from '../../src/local/seed/frontDoor/examples.ts';
import { apiFor, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const people = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
const REASON = 'The request also stores student records, which the first routing did not catch.';

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
beforeEach(async () => {
  rt = await buildTestDeps({ bootstrap: false, people });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  call = apiFor(rt.deps);
});

const idOf = async (key: 'E1' | 'E2' | 'E3' | 'E4' | 'E6'): Promise<string> => {
  const all = [...(await rt.deps.submissionReader.listByUser(people['sam-ortiz']!.oid, { limit: 100 })).items, ...(await rt.deps.submissionReader.listByUser(people['jamie-doe']!.oid, { limit: 100 })).items];
  return all.find((i) => i.title === frontDoorExample(key).title)!.id;
};
const load = async (id: string) => (await rt.deps.submissionReader.load(id))!;
const add = (id: string, who: string, body: Record<string, unknown>): Promise<ApiResult> => call('workspace.routingAdd', who, { params: { id }, body });
const ok = <T extends ApiResult>(r: T): T => {
  if (r.status !== 200) throw new Error(`expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
};

describe('adding an IT domain while the request is with the IT domains (E3: Security signed; Architecture, Applications, Project Management waiting)', () => {
  it('the coordinator adds Data with a reason: it is routed, its review is opened, Security\'s sign-off and the others are untouched', async () => {
    const id = await idOf('E3');
    const before = await load(id);
    const security = before.domainReviews.find((r) => r.domain === 'security')!;
    expect(security.status).toBe('signedOff');
    const r = ok(await add(id, 'bea-lin', { domains: ['data'], reason: REASON, expectedVersion: before.version }));
    expect(r.body.routing.routedDomains).toContain('data');
    expect(r.body.routing.rows.find((x: { domain: string }) => x.domain === 'data')).toMatchObject({ routed: true, override: { routed: true, reason: REASON, by: 'Bea Lin' } });
    const after = await load(id);
    expect(after.domainReviews.map((x) => x.domain).sort()).toEqual(['applications', 'architecture', 'data', 'projectManagement', 'security']);
    expect(after.domainReviews.find((x) => x.domain === 'data')).toMatchObject({ status: 'awaiting', openedAt: expect.any(String) });
    expect(after.domainReviews.find((x) => x.domain === 'data')).not.toHaveProperty('closedAt');
    // Everyone else exactly as they were.
    for (const old of before.domainReviews) expect(after.domainReviews.find((x) => x.domain === old.domain)).toEqual(old);
    expect(after.domainReviews.find((x) => x.domain === 'security')).toMatchObject({ status: 'signedOff', signedOffAt: security.signedOffAt });
    expect(after.stage).toBe('domainReview');
    // The routing the requester reads says Data is involved.
    const mine = ok(await call('submissions.get', 'jamie-doe', { params: { id } }));
    expect(mine.body.view.routing.find((x: { domain: string }) => x.domain === 'data')).toMatchObject({ routed: true });
    expect(mine.body.view.domainReviews.map((x: { domain: string }) => x.domain)).toContain('data');
  });

  it('writes one history entry per domain with the same reason, in the same write', async () => {
    const id = await idOf('E3');
    const before = await load(id);
    ok(await add(id, 'bea-lin', { domains: ['data', 'ai'], reason: REASON, expectedVersion: before.version }));
    const events = (await rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'routingOverride');
    expect(events.map((e) => e.domain).sort()).toEqual(['ai', 'data']);
    for (const e of events) expect(e).toMatchObject({ reason: REASON, visibility: 'staff', actor: { name: 'Bea Lin' }, detail: { routed: true, added: true, opensReview: true } });
    expect((await load(id)).version).toBe(before.version + 1);
  });

  it('the new domain\'s reviewer sees the request in their queue and can open it; before the add they could not', async () => {
    const id = await idOf('E3');
    const queue = async () => ok(await call('review.queue', 'reviewer-data', { params: { typeId: 'itRequest', domain: 'data' }, query: { status: 'awaiting' } })).body.items.map((i: { id: string }) => i.id);
    expect(await queue()).not.toContain(id);
    expect((await call('review.get', 'reviewer-data', { params: { id, domain: 'data' } })).status).toBe(403);
    ok(await add(id, 'bea-lin', { domains: ['data'], reason: REASON, expectedVersion: (await load(id)).version }));
    expect(await queue()).toContain(id);
    expect((await call('review.get', 'reviewer-data', { params: { id, domain: 'data' } })).status).toBe(200);
  });

  it('the domain\'s door requirement becomes applicable', async () => {
    const id = await idOf('E3');
    const requirement = async () => ok(await call('doors.get', 'bea-lin', { params: { id } })).body.requirements.find((r: { requirementId: string }) => r.requirementId === 'data.questions');
    expect((await requirement()).applicable).toBe(false);
    ok(await add(id, 'bea-lin', { domains: ['data'], reason: REASON, expectedVersion: (await load(id)).version }));
    expect((await requirement()).applicable).toBe(true);
  });

  it('an admin may add too', async () => {
    const id = await idOf('E3');
    ok(await add(id, 'ada-park', { domains: ['legal'], reason: REASON, expectedVersion: (await load(id)).version }));
    expect((await load(id)).domainReviews.map((r) => r.domain)).toContain('legal');
  });

  it('the requester and a domain reviewer are refused', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    for (const who of ['jamie-doe', 'sam-ortiz']) expect((await add(id, who, { domains: ['data'], reason: REASON, expectedVersion: v })).status, who).toBe(403);
    for (const who of ['reviewer-security', 'reviewer-architecture', 'reviewer-data']) expect((await add(id, who, { domains: ['data'], reason: REASON, expectedVersion: v })).status, who).toBe(403);
    expect((await add(id, undefined as never, { domains: ['data'], reason: REASON, expectedVersion: v })).status).toBe(401);
    expect((await load(id)).version).toBe(v);
  });

  it('needs a reason and at least one domain, and refuses a domain that is already routed, without changing anything', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const noReason = await add(id, 'bea-lin', { domains: ['data'], reason: '  ', expectedVersion: v });
    expect(noReason.status).toBe(409);
    expect(noReason.body.error.code).toBe('REASON_REQUIRED');
    expect((await add(id, 'bea-lin', { domains: [], reason: REASON, expectedVersion: v })).status).toBe(400);
    const already = await add(id, 'bea-lin', { domains: ['data', 'security'], reason: REASON, expectedVersion: v });
    expect(already.status).toBe(400);
    expect(JSON.stringify(already.body)).toContain('Security is already routed');
    // One sentence, at the field: the message does not repeat it.
    expect(already.body.error.message).not.toContain('already routed');
    expect(already.body.error.fieldErrors.domains).toEqual(['Security is already routed. Choose only domains that are not routed.']);
    expect((await add(id, 'bea-lin', { domains: ['nope'], reason: REASON, expectedVersion: v })).status).toBe(404);
    expect((await add(id, 'bea-lin', { domains: ['data'], reason: REASON, expectedVersion: v - 1 })).status).toBe(409);
    expect((await load(id)).version).toBe(v);
  });

  it('removing is still refused for the coordinator in this stage (override and decision routes), and so is clearing an override', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const remove = await call('workspace.routingDecide', 'bea-lin', { params: { id, domain: 'security' }, body: { kind: 'override', routed: false, reason: REASON, expectedVersion: v } });
    expect(remove.status).toBe(409);
    expect(remove.body.error.code).toBe('WRONG_STAGE');
    // The refusal has one reason: it is the message, and not also a one-item blockedBy.
    expect(remove.body.error.blockedBy).toBeUndefined();
    const addByDecide = await call('workspace.routingDecide', 'bea-lin', { params: { id, domain: 'data' }, body: { kind: 'override', routed: true, reason: REASON, expectedVersion: v } });
    expect(addByDecide.status).toBe(409);
    ok(await add(id, 'bea-lin', { domains: ['data'], reason: REASON, expectedVersion: v }));
    const clear = await call('workspace.routingClear', 'bea-lin', { params: { id, domain: 'data' }, body: { kind: 'override', reason: REASON, expectedVersion: (await load(id)).version } });
    expect(clear.status).toBe(409);
    expect(clear.body.error.code).toBe('WRONG_STAGE');
    expect((await load(id)).domainReviews.map((r) => r.domain)).toContain('data');
  });

  it('is refused in a stage the definition does not list (the request is in governance) for the coordinator, though an admin may', async () => {
    const agg = await load(await idOf('E4'));
    const id = agg.id;
    // E4 is in domain review with every domain signed; move it to governance through the real step.
    ok(await call('submissions.transition', 'bea-lin', { params: { id }, body: { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: agg.version } }));
    const v = (await load(id)).version;
    const refused = await add(id, 'bea-lin', { domains: ['legal'], reason: REASON, expectedVersion: v });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('WRONG_STAGE');
  });

  it('the preview says the coordinator may add but not remove in this stage; in triage both', async () => {
    const id = await idOf('E3');
    const p = ok(await call('workspace.routingPreview', 'bea-lin', { params: { id } })).body;
    expect(p).toMatchObject({ canChange: false, canAdd: true });
    expect(p.changeBlockedReason).toMatch(/add an IT domain, but not take one off/);
    expect(p.changeBlockedReason).not.toContain('domainReview');
    const e6 = ok(await call('workspace.routingPreview', 'bea-lin', { params: { id: await idOf('E6') } })).body;
    expect(e6).toMatchObject({ canChange: true, canAdd: true });
    expect(ok(await call('workspace.routingPreview', 'ada-park', { params: { id } })).body).toMatchObject({ canChange: true, canAdd: true });
  });

  it('no stage id is hard-coded: a definition that lists no add-only stage refuses the add in domain review', async () => {
    const id = await idOf('E3');
    const def = IT_REQUEST_DEFINITION;
    expect(def.workflow.routingAddStages).toEqual(['domainReview']);
    const { routingAddStages: _gone, ...workflow } = def.workflow;
    void _gone;
    const published = await rt.deps.definitions.getPublished('itRequest');
    // The same definition without the data: the policy answers from the definition it is given.
    const { can } = await import('@intake/shared/policy/index');
    const ws = await load(id);
    const refusal = can('routingAdd', people['bea-lin'], { def: { workflow }, submission: { ...ws, domainReviews: ws.domainReviews }, reason: REASON });
    expect(refusal).toMatchObject({ allowed: false, code: 'WRONG_STAGE' });
    expect(published?.workflow.routingAddStages).toEqual(['domainReview']);
  });
});

describe('Project Management is recounted by the routing engine (pass 2) when a domain is added', () => {
  /** A sent request that routes Data only: nonpublic data in a new way, nothing else. Project Management needs two other domains. */
  async function sentWithDataOnly(): Promise<string> {
    const { saveAnswers, runTransition } = await import('../../src/usecases/submissions/index.ts');
    const sam = people['sam-ortiz']!;
    // E1 is a draft with Part A written; its Part B is answered here so that only Data is routed.
    const id = await idOf('E1');
    const answers = {
      ...E1_FINISH_ANSWERS,
      'route.existingService': 'yes',
      'route.agreement': 'no',
      'route.newDesign': 'no',
      'route.nonPublicData': 'yes',
      'basics.involvesPHI': false,
      'route.application': 'no',
      'route.usesAI': 'no',
      'route.newProduct': 'no',
      'route.effort': 'le80',
    };
    delete (answers as Record<string, unknown>)['route.applicationKinds'];
    const seeded = await rt.deps.submissionReader.load(id);
    const saved = await saveAnswers(rt.deps, sam, id, { viewId: 'round1', answers: answers as never, expectedVersion: seeded!.version });
    await runTransition(rt.deps, sam, id, { transitionId: 'submit', expectedVersion: saved.version });
    return id;
  }

  it('adding a second domain brings Project Management in, opens its review, and says so in the history; adding it again is refused', async () => {
    const id = await sentWithDataOnly();
    const first = await load(id);
    expect(first.stage).toBe('domainReview');
    expect(first.domainReviews.map((r) => r.domain)).toEqual(['data']);
    const r = ok(await add(id, 'bea-lin', { domains: ['ai'], reason: REASON, expectedVersion: first.version }));
    // Two other domains (Data, AI) are routed, so the rule "two or more other domains" routes Project Management.
    expect(r.body.routing.facts['routing.otherDomainsRouted']).toBe(2);
    expect(r.body.routing.routedDomains.sort()).toEqual(['ai', 'data', 'projectManagement']);
    const after = await load(id);
    expect(after.domainReviews.map((x) => x.domain).sort()).toEqual(['ai', 'data', 'projectManagement']);
    expect(after.domainReviews.find((x) => x.domain === 'projectManagement')).toMatchObject({ status: 'awaiting' });
    const ev = (await rt.deps.submissionReader.history(id, { staff: true })).items.find((e) => e.action === 'routingOverride' && e.domain === 'ai')!;
    expect(ev.detail).toMatchObject({ alsoRouted: ['projectManagement'] });
    const again = await add(id, 'bea-lin', { domains: ['projectManagement'], reason: REASON, expectedVersion: after.version });
    expect(again.status).toBe(400);
  });
});
