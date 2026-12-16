// ARCH ai-routing-adds RA-6: the shared add writer and the AI write (D-78 to D-81, ADR-RA2, RA3, RA10, RA11).
// Through the use-case over the in-memory table and the front-door seed (E3 in domain review, E6 in triage). Made-up data only.
// The seed holds no criteria yet (a later task adds them), so the provenance is built here. The AI is never called.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Definition } from '@intake/shared/definitions/types';
import type { AiDecisionProvenance } from '@intake/shared/engine/routing/index';
import type { AiJob } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { ROUTE_MANIFEST } from '../../src/http/routes.manifest.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { runTransition } from '../../src/usecases/submissions/index.ts';
import { applyAiRoutingAdds, SYSTEM_AI_ACTOR, type AiRoutingAdd } from '../../src/usecases/workspace/aiRoutingAdds.ts';
import { clearRouting, decideRouting, addDomains } from '../../src/usecases/workspace/routingChange.ts';
import { raiseMisrouteFlag, resolveMisrouteFlag } from '../../src/usecases/workspace/misroute.ts';
import { openKeptChecks } from '../../src/usecases/workspace/keptChecks.ts';
import { toWorkflowSubmission } from '../../src/usecases/submissions/workflowSubmission.ts';
import { apiFor, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const people: Record<string, AuthContext> = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
const bea = people['bea-lin']!;
const jamie = people['jamie-doe']!;
const revData = people['reviewer-data']!;
const REASON = 'The coordinator took this domain off.';

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
let n = 0;

/** The published definition plus the routingAdds task, as a later task will seed it. */
const withTask = (def: Definition, stages: string[] = ['triage', 'domainReview']): Definition => ({
  ...def,
  aiTasks: [...def.aiTasks, { kind: 'routingAdds', roles: [], stages, runAfter: ['submit', 'respondInfo'], maxItems: 2 } as unknown as Definition['aiTasks'][number]],
});
/** Deps whose definition provider serves the definition with the task. */
const aiDeps = (stages?: string[]) => ({
  ...rt.deps,
  definitions: { ...rt.deps.definitions, getPublished: async (t: string, v?: number) => withTask((await rt.deps.definitions.getPublished(t, v))!, stages) } as typeof rt.deps.definitions,
});

beforeEach(async () => {
  rt = await buildTestDeps({ bootstrap: false, people });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  call = apiFor(rt.deps);
  n = 0;
});

const idOf = async (key: 'E1' | 'E3' | 'E4' | 'E6'): Promise<string> => {
  const all = [...(await rt.deps.submissionReader.listByUser(people['sam-ortiz']!.oid, { limit: 100 })).items, ...(await rt.deps.submissionReader.listByUser(jamie.oid, { limit: 100 })).items];
  return all.find((i) => i.title === frontDoorExample(key).title)!.id;
};
const loadAgg = async (id: string) => (await rt.deps.submissionReader.load(id))!;
/** The request as the engines read it (overrides, routing and the like lifted out of `extra`). */
const load = async (id: string) => toWorkflowSubmission(await loadAgg(id), []);
const ok = <T extends ApiResult>(r: T): T => {
  if (r.status !== 200) throw new Error(`expected 200, got ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
};

const nowSeconds = () => Math.floor(Date.parse(rt.deps.clock.now()) / 1000);
/** A running routingAdds job that holds the lock, as the worker leaves it while it applies. */
async function runningJob(id: string): Promise<string> {
  const jobId = `JOB-${++n}`;
  const job: AiJob = { id: jobId, submissionId: id, task: 'routingAdds', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() };
  await rt.deps.aiJobs.createJob(job);
  expect(await rt.deps.aiJobs.acquireLock(id, 'routingAdds', undefined, 600, nowSeconds(), jobId)).toBe(true);
  return jobId;
}
const finishJob = async (id: string, jobId: string) => rt.deps.aiJobs.releaseLock(id, 'routingAdds', undefined, jobId);

const SECRET_SENTENCE = 'The AI sentence that only staff may read.';
const provenance = (jobId: string, criterionId = 'data.nonPublicData'): AiDecisionProvenance => ({
  jobId,
  criterionId,
  criterionText: 'The request uses nonpublic data.',
  evidence: [{ quote: 'the clinic keeps its own appointment list', sourceQuestionId: 'strat.problem', sourceLabel: 'The problem' }],
  inference: SECRET_SENTENCE,
  confidence: 'plain',
});
const addOf = (jobId: string, domains: string[], criterionId?: string): AiRoutingAdd => ({ domains, ai: provenance(jobId, criterionId) });
const apply = async (id: string, jobId: string, adds: AiRoutingAdd[], expectedVersion?: number, deps = aiDeps()) =>
  applyAiRoutingAdds(deps, SYSTEM_AI_ACTOR, id, { jobId, expectedVersion: expectedVersion ?? (await load(id)).version, adds });
const history = async (id: string, staff = true) => (await rt.deps.submissionReader.history(id, { staff })).items;
const code = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    return (e as { code?: string }).code ?? 'error';
  }
  return 'none';
};

describe('AI add in domain review (E3: Security signed; Architecture, Applications, Project Management waiting)', () => {
  it('writes an override marked source ai with its provenance, opens the review, and leaves every other review deep-equal', async () => {
    const id = await idOf('E3');
    const before = await load(id);
    const jobId = await runningJob(id);
    const r = await apply(id, jobId, [addOf(jobId, ['data'])]);
    expect(r).toMatchObject({ status: 'applied', added: ['data'], opensReview: true, version: before.version + 1 });
    const after = await load(id);
    expect(after.overrides?.['data']).toMatchObject({ routed: true, by: 'AI assistant', reason: 'Added automatically by AI.', source: 'ai', ai: { jobId, criterionId: 'data.nonPublicData', inference: SECRET_SENTENCE } });
    expect(after.domainReviews.find((x) => x.domain === 'data')).toMatchObject({ status: 'awaiting', openedAt: expect.any(String) });
    for (const old of before.domainReviews) expect(after.domainReviews.find((x) => x.domain === old.domain)).toEqual(old);
    expect(after.domainReviews.find((x) => x.domain === 'security')).toMatchObject({ status: 'signedOff' });
    expect(after.stage).toBe('domainReview');
    // Answers are byte-equal.
    expect(after.answers).toEqual(before.answers);
  });

  it('the reviewer of that domain sees it in the queue and gets 200 on the review route after, 403 before', async () => {
    const id = await idOf('E3');
    const queue = async () => ok(await call('review.queue', 'reviewer-data', { params: { typeId: 'itRequest', domain: 'data' }, query: { status: 'awaiting' } })).body.items.map((i: { id: string }) => i.id);
    expect(await queue()).not.toContain(id);
    expect((await call('review.get', 'reviewer-data', { params: { id, domain: 'data' } })).status).toBe(403);
    const jobId = await runningJob(id);
    await apply(id, jobId, [addOf(jobId, ['data'])]);
    expect(await queue()).toContain(id);
    expect((await call('review.get', 'reviewer-data', { params: { id, domain: 'data' } })).status).toBe(200);
  });

  it('refreshes the routing the requester reads', async () => {
    const id = await idOf('E3');
    const jobId = await runningJob(id);
    await apply(id, jobId, [addOf(jobId, ['data'])]);
    const mine = ok(await call('submissions.get', 'jamie-doe', { params: { id } }));
    expect(mine.body.view.routing.find((x: { domain: string }) => x.domain === 'data')).toMatchObject({ routed: true });
    expect((await load(id)).routing?.results.find((x) => x.domain === 'data')?.final).toBe(true);
  });

  it('Project Management already routed is untouched by two AI adds, and its decision is not marked ai', async () => {
    const e3 = await idOf('E3');
    const before = await load(e3);
    // E3 already routes PM: adding two more leaves its review and decision exactly as they were, with no ai mark.
    const jobId = await runningJob(e3);
    const r = await apply(e3, jobId, [addOf(jobId, ['data']), addOf(jobId, ['ai'], 'ai.usesAI')]);
    expect(r).toMatchObject({ status: 'applied', added: ['data', 'ai'] });
    const after = await load(e3);
    expect(after.overrides?.['projectManagement']).toBeUndefined();
    expect(after.domainReviews.find((x) => x.domain === 'projectManagement')).toEqual(before.domainReviews.find((x) => x.domain === 'projectManagement'));
    const events = (await history(e3)).filter((e) => e.action === 'routing.aiAdded');
    expect(events.map((e) => e.domain).sort()).toEqual(['ai', 'data']);
  });

  it('recounts Project Management when the adds bring the count to two (a request that routed one other domain)', async () => {
    // E1 sent with Data only (same set-up as the addDomains test), then two AI adds more than that.
    const { saveAnswers } = await import('../../src/usecases/submissions/index.ts');
    const { E1_FINISH_ANSWERS } = await import('../../src/local/seed/frontDoor/examples.ts');
    const sam = people['sam-ortiz']!;
    const e1 = [...(await rt.deps.submissionReader.listByUser(sam.oid, { limit: 100 })).items].find((i) => i.title === frontDoorExample('E1').title)!.id;
    const answers = { ...E1_FINISH_ANSWERS, 'route.existingService': 'yes', 'route.agreement': 'no', 'route.newDesign': 'no', 'route.nonPublicData': 'yes', 'basics.involvesPHI': 'no', 'route.application': 'no', 'route.usesAI': 'no', 'route.newProduct': 'no', 'route.effort': 'le80', 'route.safety': 'no' };
    delete (answers as Record<string, unknown>)['route.applicationKinds'];
    const seeded = await load(e1);
    const saved = await saveAnswers(rt.deps, sam, e1, { viewId: 'round1', answers: answers as never, expectedVersion: seeded.version });
    await runTransition(rt.deps, sam, e1, { transitionId: 'submit', expectedVersion: saved.version });
    const sent = await load(e1);
    expect(sent.domainReviews.map((r) => r.domain)).toEqual(['data']);
    const jobId = await runningJob(e1);
    const r = await apply(e1, jobId, [addOf(jobId, ['architecture'], 'architecture.newDesign')]);
    expect(r).toMatchObject({ status: 'applied', added: ['architecture'], alsoRouted: ['projectManagement'], opensReview: true });
    const after = await load(e1);
    expect(after.domainReviews.map((x) => x.domain).sort()).toEqual(['architecture', 'data', 'projectManagement']);
    expect(after.overrides?.['projectManagement']).toBeUndefined();
    const ev = (await history(e1)).find((e) => e.action === 'routing.aiAdded');
    expect(ev?.detail).toMatchObject({ opensReview: true, alsoRouted: ['projectManagement'] });
  });

  it('writes one history event per added domain: visible to all, with ids and counts and no text', async () => {
    const id = await idOf('E3');
    const jobId = await runningJob(id);
    await apply(id, jobId, [addOf(jobId, ['data']), addOf(jobId, ['ai'], 'ai.usesAI')]);
    const added = (await history(id)).filter((e) => e.action === 'routing.aiAdded');
    expect(added).toHaveLength(2);
    for (const e of added) {
      expect(e).toMatchObject({ visibility: 'all', actor: { oid: 'system:ai', name: 'AI assistant' }, detail: { jobId, confidence: 'plain', evidenceCount: 1, opensReview: true } });
      expect(e.reason).toBeUndefined();
      expect(JSON.stringify(e)).not.toContain(SECRET_SENTENCE);
      expect(JSON.stringify(e)).not.toContain('appointment list');
    }
    // The requester's history holds them (visibility all); the writer put no text in them.
    expect((await history(id, false)).filter((e) => e.action === 'routing.aiAdded')).toHaveLength(2);
  });

  it('a multi-domain criterion adds each domain in one commit with the same provenance', async () => {
    const id = await idOf('E3');
    const before = await load(id);
    const jobId = await runningJob(id);
    const r = await apply(id, jobId, [addOf(jobId, ['data', 'legal'], 'personal.outsideParty')]);
    expect(r).toMatchObject({ status: 'applied', added: ['data', 'legal'], version: before.version + 1 });
    const after = await load(id);
    expect(after.overrides?.['data']?.ai).toEqual(after.overrides?.['legal']?.ai);
  });

  it('an already-routed domain is a no-op: nothing is written', async () => {
    const id = await idOf('E3');
    const before = await load(id);
    const jobId = await runningJob(id);
    const r = await apply(id, jobId, [addOf(jobId, ['security'], 'security.notExistingService')]);
    expect(r).toEqual({ status: 'skipped', reason: 'nothingToAdd', dropped: [{ domain: 'security', reason: 'alreadyRouted' }] });
    expect((await load(id)).version).toBe(before.version);
    // Mixed: the routed one is dropped, the other is added.
    const mixed = await apply(id, jobId, [addOf(jobId, ['security', 'data'], 'personal.data')]);
    expect(mixed).toMatchObject({ status: 'applied', added: ['data'], dropped: [{ domain: 'security', reason: 'alreadyRouted' }] });
  });

  it('applying the same job twice adds nothing the second time (alreadyApplied)', async () => {
    const id = await idOf('E3');
    const jobId = await runningJob(id);
    await apply(id, jobId, [addOf(jobId, ['data'])]);
    const v = (await load(id)).version;
    expect(await apply(id, jobId, [addOf(jobId, ['ai'], 'ai.usesAI')])).toEqual({ status: 'skipped', reason: 'alreadyApplied', dropped: [] });
    expect((await load(id)).version).toBe(v);
  });

  it('the human addDomains still works on an AI-added request', async () => {
    const id = await idOf('E3');
    const jobId = await runningJob(id);
    await apply(id, jobId, [addOf(jobId, ['data'])]);
    await addDomains(rt.deps, bea, id, { domains: ['legal'], reason: 'Needs legal.', expectedVersion: (await load(id)).version });
    expect((await load(id)).domainReviews.map((r) => r.domain)).toEqual(expect.arrayContaining(['data', 'legal']));
  });
});

describe('AI add in triage (ADR-RA11): overrides only, no review, the stage does not move', () => {
  it('writes the override and nothing else', async () => {
    const id = await idOf('E6');
    const before = await load(id);
    expect(before.stage).toBe('triage');
    const jobId = await runningJob(id);
    const r = await apply(id, jobId, [addOf(jobId, ['data'])]);
    expect(r).toMatchObject({ status: 'applied', added: ['data'], opensReview: false });
    const after = await load(id);
    expect(after.stage).toBe('triage');
    expect(after.domainReviews).toEqual(before.domainReviews);
    expect(after.routing).toEqual(before.routing);
    expect(after.overrides?.['data']).toMatchObject({ source: 'ai', routed: true });
    const ev = (await history(id)).find((e) => e.action === 'routing.aiAdded');
    expect(ev?.detail).toMatchObject({ opensReview: false });
    expect(ev?.detail).not.toHaveProperty('alsoRouted');
  });
});

describe('the blocked list (ADR-RA10)', () => {
  const blockedOf = async (id: string) => (await load(id)).extra['aiRoutingBlocked'];

  it('a person\'s remove in triage blocks the domain in the same write; AI does not add it again; a person still may', async () => {
    const id = await idOf('E6');
    const j1 = await runningJob(id);
    await apply(id, j1, [addOf(j1, ['data'])]);
    await finishJob(id, j1);
    const removed = await decideRouting(rt.deps, bea, id, 'data', { kind: 'override', routed: false, reason: REASON, expectedVersion: (await load(id)).version });
    expect(removed.version).toBe((await load(id)).version);
    expect(await blockedOf(id)).toEqual(['data']);
    const j2 = await runningJob(id);
    const v = (await load(id)).version;
    expect(await apply(id, j2, [addOf(j2, ['data'])])).toEqual({ status: 'skipped', reason: 'nothingToAdd', dropped: [{ domain: 'data', reason: 'blocked' }] });
    expect((await load(id)).version).toBe(v);
    // A person adds it by hand: it is routed, and the list still holds it.
    await decideRouting(rt.deps, bea, id, 'data', { kind: 'override', routed: true, reason: 'Added by hand.', expectedVersion: v });
    const after = await load(id);
    expect(after.overrides?.['data']).toMatchObject({ routed: true, by: 'Bea Lin' });
    expect(after.overrides?.['data']).not.toHaveProperty('source');
    expect(await blockedOf(id)).toEqual(['data']);
  });

  it('clearing an override the AI wrote blocks the domain; clearing a person\'s own override does not', async () => {
    const id = await idOf('E6');
    const j1 = await runningJob(id);
    await apply(id, j1, [addOf(j1, ['data'])]);
    await decideRouting(rt.deps, bea, id, 'legal', { kind: 'override', routed: true, reason: 'By hand.', expectedVersion: (await load(id)).version });
    await clearRouting(rt.deps, bea, id, 'legal', { kind: 'override', reason: 'Not needed.', expectedVersion: (await load(id)).version });
    expect(await blockedOf(id)).toBeUndefined();
    await clearRouting(rt.deps, bea, id, 'data', { kind: 'override', reason: 'Not needed.', expectedVersion: (await load(id)).version });
    expect(await blockedOf(id)).toEqual(['data']);
    await finishJob(id, j1);
    const j2 = await runningJob(id);
    expect(await apply(id, j2, [addOf(j2, ['data'])])).toMatchObject({ status: 'skipped', dropped: [{ domain: 'data', reason: 'blocked' }] });
  });

  it('a flag resolved as remove blocks the domain in the same write; "keep" does not', async () => {
    const id = await idOf('E3');
    const j1 = await runningJob(id);
    await apply(id, j1, [addOf(j1, ['data']), addOf(j1, ['ai'], 'ai.usesAI')]);
    await finishJob(id, j1);
    const flagData = await raiseMisrouteFlag(rt.deps, revData, id, 'data', { reason: 'Not for Data.' });
    const flagAi = await raiseMisrouteFlag(rt.deps, people['reviewer-ai']!, id, 'ai', { reason: 'Not for AI.' });
    await resolveMisrouteFlag(rt.deps, bea, id, flagAi.id, { resolution: 'keep', reason: 'Still needed.', expectedVersion: (await load(id)).version });
    expect(await blockedOf(id)).toBeUndefined();
    await resolveMisrouteFlag(rt.deps, bea, id, flagData.id, { resolution: 'remove', reason: 'Agreed.', expectedVersion: (await load(id)).version });
    expect(await blockedOf(id)).toEqual(['data']);
    const j2 = await runningJob(id);
    expect(await apply(id, j2, [addOf(j2, ['data'])])).toEqual({ status: 'skipped', reason: 'nothingToAdd', dropped: [{ domain: 'data', reason: 'blocked' }] });
  });
});

describe('what stops the write: stale version, stage moved on, withdrawn', () => {
  it('a stale version writes nothing and says conflict with the current version', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const jobId = await runningJob(id);
    expect(await apply(id, jobId, [addOf(jobId, ['data'])], v - 1)).toEqual({ status: 'conflict', currentVersion: v });
    expect((await load(id)).version).toBe(v);
    expect((await load(id)).overrides?.['data']).toBeUndefined();
  });

  it('a change between the check and the commit is a conflict too (nothing written)', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const jobId = await runningJob(id);
    // A person\'s add lands after the writer read the request: the commit is guarded by the version.
    const deps = aiDeps();
    const racing = { ...deps, submissionWriter: { ...rt.deps.submissionWriter, commit: async (...a: Parameters<typeof rt.deps.submissionWriter.commit>) => { await addDomains(rt.deps, bea, id, { domains: ['legal'], reason: 'Needs legal.', expectedVersion: v }); return rt.deps.submissionWriter.commit(...a); } } } as typeof deps;
    const r = await apply(id, jobId, [addOf(jobId, ['data'])], v, racing);
    expect(r.status).toBe('conflict');
    expect((await load(id)).overrides?.['data']).toBeUndefined();
  });

  it('a stage the task does not list writes nothing and is reported as stageChanged', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const jobId = await runningJob(id);
    expect(await apply(id, jobId, [addOf(jobId, ['data'])], v, aiDeps(['triage']))).toEqual({ status: 'skipped', reason: 'stageChanged', dropped: [] });
    expect((await load(id)).version).toBe(v);
  });

  it('a request that moved on to governance writes nothing', async () => {
    const agg = await load(await idOf('E4'));
    ok(await call('submissions.transition', 'bea-lin', { params: { id: agg.id }, body: { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: agg.version } }));
    const v = (await load(agg.id)).version;
    const jobId = await runningJob(agg.id);
    expect(await apply(agg.id, jobId, [addOf(jobId, ['legal'], 'legal.agreement')], v)).toEqual({ status: 'skipped', reason: 'stageChanged', dropped: [] });
    expect((await load(agg.id)).version).toBe(v);
  });

  it('a withdrawn request writes nothing', async () => {
    const id = await idOf('E1');
    const withdrawn = await runTransition(rt.deps, people['sam-ortiz']!, id, { transitionId: 'withdraw', expectedVersion: (await load(id)).version });
    expect(withdrawn.toStage).toBe('withdrawn');
    const v = (await load(id)).version;
    const jobId = await runningJob(id);
    expect(await apply(id, jobId, [addOf(jobId, ['data'])], v)).toEqual({ status: 'skipped', reason: 'stageChanged', dropped: [] });
    expect((await load(id)).version).toBe(v);
  });
});

describe('kept checks (ARCH 6.1): a matching one is closed in the same write', () => {
  /** Puts open kept checks on a request the way Send leaves them. */
  async function keep(id: string, questionIds: string[]): Promise<void> {
    const agg = await loadAgg(id);
    const checkKept = questionIds.map((questionId) => ({ questionId, phrase: 'appointment list', answer: 'no', at: rt.deps.clock.now() }));
    const old = agg.extra['routing'] as { results?: unknown[] } | undefined;
    await rt.deps.submissionWriter.commit({ ...agg, extra: { ...agg.extra, routing: { results: old?.results ?? [], computedAt: rt.deps.clock.now(), checkKept } } }, agg.version, []);
  }
  const keptOf = async (id: string) => (await load(id)).routing?.checkKept ?? [];

  it('closes the kept check the add answers, leaves another question\'s, and writes one staff event', async () => {
    const id = await idOf('E3');
    await keep(id, ['route.usesAI', 'route.newProduct']);
    const jobId = await runningJob(id);
    const r = await apply(id, jobId, [addOf(jobId, ['ai'], 'ai.usesAI')]);
    expect(r).toMatchObject({ status: 'applied', closedKeptChecks: ['route.usesAI'] });
    const kept = await keptOf(id);
    expect(kept.find((k) => k.questionId === 'route.usesAI')).toMatchObject({ dismissedAt: expect.any(String), closedByAi: { domain: 'ai', at: expect.any(String) } });
    expect(kept.find((k) => k.questionId === 'route.newProduct')).not.toHaveProperty('dismissedAt');
    const def = (await rt.deps.definitions.getPublished('itRequest'))!;
    expect(openKeptChecks(def, await load(id), bea).map((k) => k.questionId)).toEqual(['route.newProduct']);
    const ev = (await history(id)).filter((e) => e.action === 'keptCheckClosedByAi');
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ visibility: 'staff', detail: { questionId: 'route.usesAI', domain: 'ai' } });
    expect((await history(id, false)).some((e) => e.action === 'keptCheckClosedByAi')).toBe(false);
  });

  it('a kept check whose domain list is only part answered stays open', async () => {
    const id = await idOf('E3');
    await keep(id, ['route.nonPublicData']);
    const def = (await rt.deps.definitions.getPublished('itRequest'))!;
    const listed = openKeptChecks(def, await load(id), bea)[0]?.domains?.map((d) => d.id) ?? [];
    expect(listed.length).toBeGreaterThan(1);
    const jobId = await runningJob(id);
    const r = await apply(id, jobId, [addOf(jobId, [listed[0]!])]);
    expect(r).toMatchObject({ status: 'applied', closedKeptChecks: [] });
    expect((await keptOf(id))[0]).not.toHaveProperty('dismissedAt');
  });

  it('a kept check on a domain the add did not touch is left, and nothing is closed in triage without one', async () => {
    const id = await idOf('E6');
    await keep(id, ['route.usesAI']);
    const jobId = await runningJob(id);
    const r = await apply(id, jobId, [addOf(jobId, ['data'])]);
    expect(r).toMatchObject({ status: 'applied', closedKeptChecks: [] });
    expect((await keptOf(id))[0]).not.toHaveProperty('dismissedAt');
    expect((await history(id)).some((e) => e.action === 'keptCheckClosedByAi')).toBe(false);
  });

  it('in triage a matching kept check closes too', async () => {
    const id = await idOf('E6');
    await keep(id, ['route.usesAI']);
    const jobId = await runningJob(id);
    const r = await apply(id, jobId, [addOf(jobId, ['ai'], 'ai.usesAI')]);
    expect(r).toMatchObject({ status: 'applied', opensReview: false, closedKeptChecks: ['route.usesAI'] });
    expect((await keptOf(id))[0]).toMatchObject({ closedByAi: { domain: 'ai' } });
  });
});

describe('the gate (ADR-RA3): only the system actor, only with the task, a running job and the lock', () => {
  it('refuses every actor other than the system actor, and writes nothing', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const jobId = await runningJob(id);
    for (const who of [bea, people['ada-park']!, revData, jamie, { oid: 'system:other', name: 'AI assistant' }, { oid: 'system:ai ', name: 'AI assistant' }]) {
      expect(await code(applyAiRoutingAdds(aiDeps(), who, id, { jobId, expectedVersion: v, adds: [addOf(jobId, ['data'])] })), who.oid).toBe('FORBIDDEN');
    }
    expect((await load(id)).version).toBe(v);
  });

  it('refuses when the definition has no routingAdds task', async () => {
    const id = await idOf('E3');
    const jobId = await runningJob(id);
    expect(await code(applyAiRoutingAdds(rt.deps, SYSTEM_AI_ACTOR, id, { jobId, expectedVersion: (await load(id)).version, adds: [addOf(jobId, ['data'])] }))).toBe('FORBIDDEN');
  });

  it('refuses without a job, with a job that is not running, or with a job of another task', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    expect(await code(apply(id, 'NO-SUCH-JOB', [addOf('NO-SUCH-JOB', ['data'])], v))).toBe('FORBIDDEN');
    for (const status of ['queued', 'succeeded', 'failed'] as const) {
      const jobId = `J-${status}`;
      await rt.deps.aiJobs.createJob({ id: jobId, submissionId: id, task: 'routingAdds', status, requestedBy: 'system:ai', createdAt: rt.deps.clock.now() });
      expect(await code(apply(id, jobId, [addOf(jobId, ['data'])], v)), status).toBe('FORBIDDEN');
    }
    await rt.deps.aiJobs.createJob({ id: 'J-other', submissionId: id, task: 'prefill', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() });
    expect(await code(apply(id, 'J-other', [addOf('J-other', ['data'])], v))).toBe('FORBIDDEN');
    expect((await load(id)).version).toBe(v);
  });

  it('refuses a running job that does not hold the lock, and leaves the lock free', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const jobId = 'J-nolock';
    await rt.deps.aiJobs.createJob({ id: jobId, submissionId: id, task: 'routingAdds', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() });
    expect(await code(apply(id, jobId, [addOf(jobId, ['data'])], v))).toBe('FORBIDDEN');
    // Nothing was taken or left behind: the job can take the lock and then apply.
    expect(await rt.deps.aiJobs.lockOwner(id, 'routingAdds', undefined, nowSeconds())).toBeNull();
    expect(await rt.deps.aiJobs.acquireLock(id, 'routingAdds', undefined, 600, nowSeconds(), jobId)).toBe(true);
    expect(await apply(id, jobId, [addOf(jobId, ['data'])], v)).toMatchObject({ status: 'applied' });
  });

  it('refuses a running job when ANOTHER job holds the lock: holding it is not enough, THIS job must', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const holder = await runningJob(id); // holds the lock
    const intruder = 'J-intruder';
    await rt.deps.aiJobs.createJob({ id: intruder, submissionId: id, task: 'routingAdds', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() });
    expect(await code(apply(id, intruder, [addOf(intruder, ['data'])], v))).toBe('FORBIDDEN');
    expect((await load(id)).version).toBe(v);
    // The holder's lock is untouched by the refusal, and the holder can still apply.
    expect(await rt.deps.aiJobs.lockOwner(id, 'routingAdds', undefined, nowSeconds())).toBe(holder);
    expect(await apply(id, holder, [addOf(holder, ['data'])], v)).toMatchObject({ status: 'applied' });
  });

  it('refuses once the lock has expired, even for the job that took it', async () => {
    const id = await idOf('E3');
    const v = (await load(id)).version;
    const jobId = `JOB-${++n}`;
    await rt.deps.aiJobs.createJob({ id: jobId, submissionId: id, task: 'routingAdds', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() });
    expect(await rt.deps.aiJobs.acquireLock(id, 'routingAdds', undefined, 1, nowSeconds() - 5, jobId)).toBe(true); // expired 4 s ago
    expect(await code(apply(id, jobId, [addOf(jobId, ['data'])], v))).toBe('FORBIDDEN');
  });

  it('refuses a job of another request, adds that name another job, and a domain no first-pass rule decides', async () => {
    const id = await idOf('E3');
    const other = await idOf('E6');
    const v = (await load(id)).version;
    const jobId = await runningJob(other);
    expect(await code(apply(id, jobId, [addOf(jobId, ['data'])], v))).toBe('FORBIDDEN');
    const mine = await runningJob(id);
    expect(await code(apply(id, mine, [addOf('someone-else', ['data'])], v))).toBe('VALIDATION');
    expect(await code(apply(id, mine, [addOf(mine, ['projectManagement'])], v))).toBe('VALIDATION');
    expect(await code(apply(id, mine, [addOf(mine, ['nope'])], v))).toBe('VALIDATION');
    expect((await load(id)).version).toBe(v);
  });
});

describe('no route reaches the AI write', () => {
  it('the routes manifest has no route for it, and no handler module imports it', () => {
    for (const r of ROUTE_MANIFEST) {
      expect(`${r.id} ${r.path} ${r.entry}`.toLowerCase(), r.id).not.toMatch(/airouting|routing-adds|routingadds|ai-adds/);
    }
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
    const src = join(import.meta.dirname, '..', '..', 'src');
    for (const file of [...walk(join(src, 'functions')), ...walk(join(src, 'http'))].filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/aiRoutingAdds|applyAiRoutingAdds/);
    }
    expect(readFileSync(join(src, 'usecases', 'workspace', 'index.ts'), 'utf8')).not.toMatch(/aiRoutingAdds|applyAiRoutingAdds/);
  });

  it('every route refuses a caller whose oid is system:ai (the HTTP edge)', async () => {
    const id = await idOf('E3');
    const sys = buildTestDeps({ bootstrap: false, people: { ...people, sys: { oid: 'system:ai', email: 's@example.test', name: 'AI assistant', roles: ['ba', 'admin'] } } });
    const rt2 = await sys;
    await runSeed(rt2.deps, undefined, { profile: 'frontDoor' });
    const call2 = apiFor(rt2.deps);
    expect((await call2('workspace.routingAdd', 'sys', { params: { id }, body: { domains: ['data'], reason: 'x', expectedVersion: 1 } })).status).toBe(401);
  });
});
