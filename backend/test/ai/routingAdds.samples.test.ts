// Can the hosted site's AI routing job (routingAdds, HOSTED_ITR_ROUTING_AI=on) add an IT domain to a seeded sample that is ready for a
// governance decision, and does that block `toGovernance` or `recordDecision`? Front-door seed with the task switched on, in-memory table,
// and a scripted fake model that answers only after the seed has finished: no network, no real AI.
//
// The hosted start-up seeds with the live job queue (backend/src/local/hosted/runtime.ts -> buildLocalRuntime: InlineJobQueue + runAiJob), so
// each `submit` of the seed queues a routingAdds job that starts at once and reads the request while the seed is still moving it on. The queue
// below starts each job at enqueue time and the fake model holds every call until the seed is done, which is the slow-model order of the hosted
// site: the call is made while the sample is still in domain review, and the reply lands after the seed moved the sample on.
import { describe, expect, it } from 'vitest';
import type { AiJob } from '@intake/shared/ports/ai';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { aiJobFromItem } from '../../src/adapters/table/mappers/ai.ts';
import type { HandlerDeps } from '../../src/http/types.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { ExampleDriver, frontDoorExample, type ExampleKey } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { SteppedClock } from '../../src/local/seed/steppedClock.ts';
import { runAiJob } from '../../src/usecases/ai/index.ts';
import { queueRoutingAddsJob } from '../../src/usecases/ai/routingAddsJob.ts';
import { getSubmission, runTransition, saveAnswers, toWorkflowSubmission } from '../../src/usecases/submissions/index.ts';
import { buildTestDeps } from '../helpers/deps.ts';

const people: Record<string, AuthContext> = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
const bea = people['bea-lin']!;

const SAMPLES = ['E4', 'E7', 'E8', 'E9'] as const satisfies readonly ExampleKey[];

/** A model that is asked during the seed, says nothing until `release()`, then proposes Legal (a domain none of the four samples routes) quoting the sample's own words. */
class SlowModel implements LlmClient {
  readonly texts: string[] = [];
  /** For each call, the beneficiaries sentence of the request it is about and the stage that request was in when the call was made (filled by the world's hook). */
  readonly calls: { beneficiaries: string; stage: string }[] = [];
  private open!: () => void;
  private readonly gate = new Promise<void>((resolve) => {
    this.open = resolve;
  });
  /** The words each sample is quoted by, filled once the seed is done (the model is only answering after that). */
  quotes: { key: ExampleKey; quote: string }[] = [];
  onCall: ((text: string) => Promise<void>) | undefined;
  release(): void {
    this.open();
  }
  async generate(request: LlmRequest): Promise<LlmResponse> {
    const text = request.messages.map((m) => m.content).join('\n');
    this.texts.push(text);
    await this.onCall?.(text);
    await this.gate;
    const mine = this.quotes.find((q) => text.includes(q.quote));
    const json = mine
      ? { adds: [{ criterionId: 'legal.agreement', evidence: [mine.quote], inference: 'The request may need a contract review.' }] }
      : { adds: [] };
    return { json, model: 'fake-model', usage: { inputTokens: 10, outputTokens: 5 }, latencyMs: 1 };
  }
}

async function world() {
  const rt = await buildTestDeps({ bootstrap: false, people });
  const model = new SlowModel();
  const running: Promise<void>[] = [];
  const base: HandlerDeps = { ...rt.deps, llm: model };
  // Starts the job at enqueue time, as the hosted InlineJobQueue does (a macrotask later; here the nearest the in-memory table allows).
  const deps: HandlerDeps = { ...base, jobQueue: { enqueue: async (m) => void running.push(runAiJob(deps, m).catch(() => undefined)) } };

  const idOf = async (key: ExampleKey): Promise<string> => {
    const spec = frontDoorExample(key);
    const page = await deps.submissionReader.listByUser(people[spec.owner]!.oid, { limit: 100 });
    return page.items.find((i) => i.title === spec.title)!.id;
  };
  const load = async (id: string) => (await deps.submissionReader.load(id))!;
  // Which request a model call is about (the one whose beneficiaries sentence is in the prompt), and the stage it is in at the moment of the call.
  model.onCall = async (text) => {
    for (const owner of ['sam-ortiz', 'jamie-doe']) {
      for (const item of (await deps.submissionReader.listByUser(people[owner]!.oid, { limit: 100 })).items) {
        const ws = (await deps.submissionReader.load(item.id))!;
        const beneficiaries = String(ws.answers['basics.beneficiaries'] ?? '').replace(/\.$/, '');
        if (beneficiaries !== '' && text.includes(beneficiaries)) model.calls.push({ beneficiaries, stage: ws.stage });
      }
    }
  };
  const seedDone = runSeed(deps, undefined, { profile: 'frontDoor', itrRoutingAi: true });
  return { rt, deps, model, running, idOf, load, seedDone };
}

const checks = async (deps: HandlerDeps, id: string) => (await deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'routing.aiChecked');
const jobsOf = async (rt: Awaited<ReturnType<typeof world>>['rt'], id: string): Promise<AiJob[]> =>
  (await rt.table.query({ pk: `SUB#${id}`, sk: { beginsWith: 'AIJOB#' } })).items.map(aiJobFromItem).filter((j) => j.task === 'routingAdds');

/** The seed, with the model still silent; then the model answers and every job ends. */
async function seedThenAnswer() {
  const w = await world();
  // The quotes are known only once the seed made the samples: the owner's beneficiaries sentence, which says nothing about contracts.
  // (The seed runs first; the fake looks the quotes up when it answers, so setting them after the seed is early enough.)
  const report = await w.seedDone;
  expect(report.freshStore).toBe(true);
  for (const key of SAMPLES) {
    const ws = await w.load(await w.idOf(key));
    w.model.quotes.push({ key, quote: String(ws.answers['basics.beneficiaries']).replace(/\.$/, '') });
  }
  return w;
}

describe('the AI routing job and the samples that are ready for a governance decision', () => {
  it('precondition: the model is called for E4, E7, E8 and E9 DURING the seed, while each is still in domain review, and answers only after the seed moved E7, E8 and E9 to governance', async () => {
    const w = await seedThenAnswer();
    for (const key of SAMPLES) {
      const quote = w.model.quotes.find((q) => q.key === key)!.quote;
      const calls = w.model.calls.filter((c) => c.beneficiaries === quote);
      expect(calls, `${key}: one model call`).toHaveLength(1);
      expect(calls[0]!.stage, `${key} at the moment of the call`).toBe('domainReview');
    }
    // The seed is finished and the model has not answered: E7, E8 and E9 are already in governance, E4 is still in domain review.
    for (const key of SAMPLES) expect((await w.load(await w.idOf(key))).stage, key).toBe(key === 'E4' ? 'domainReview' : 'governance');
    w.model.release();
    await Promise.all(w.running);
  });

  it('E7, E8 and E9 (governance): a late AI reply is NOT applied (the stage gate of applyAiRoutingAdds), no domain is added, and the decision can still be recorded', async () => {
    const w = await seedThenAnswer();
    // Before the reply: all three are in governance, every routed domain signed.
    const before: Record<string, number> = {};
    for (const key of ['E7', 'E8', 'E9'] as const) {
      const ws = await w.load(await w.idOf(key));
      expect(ws.stage, key).toBe('governance');
      expect(ws.domainReviews, key).toHaveLength(3);
      before[key] = ws.domainReviews.length;
    }
    w.model.release();
    await Promise.all(w.running);

    for (const key of ['E7', 'E8', 'E9'] as const) {
      const id = await w.idOf(key);
      const ws = await w.load(id);
      // Nothing was added: same three reviews, all signed, no AI decision stored, no "domain added" history line.
      expect(ws.stage, key).toBe('governance');
      expect(ws.domainReviews.map((r) => r.status), key).toEqual(['signedOff', 'signedOff', 'signedOff']);
      expect(ws.domainReviews, key).toHaveLength(before[key]!);
      const wf = toWorkflowSubmission(ws, []);
      expect(Object.values(wf.overrides ?? {}).some((d) => d?.ai !== undefined), key).toBe(false);
      expect(Object.values(wf.manualDecisions ?? {}).some((d) => d?.ai !== undefined), key).toBe(false);
      const events = (await w.deps.submissionReader.history(id, { staff: true })).items;
      expect(events.some((e) => e.action === 'routing.aiAdded'), key).toBe(false);
      // The job ended on the stage gate and says so: skipped, "stageChanged", nothing added.
      const [checked] = await checks(w.deps, id);
      expect(checked?.detail, key).toMatchObject({ outcome: 'skipped', reason: 'stageChanged', added: 0 });
      expect((await jobsOf(w.rt, id)).map((j) => j.status), key).toEqual(['succeeded']);
      // Nothing blocks the decision: the only things the engine still asks for are the three answers of the decision form
      // (the Governance page checks those itself, and "Send to governance" is no longer in play).
      const read = await getSubmission(w.deps, bea, id);
      const record = read.actions.find((a) => a.transitionId === 'recordDecision')!;
      for (const reason of record.reasons) expect(reason, key).toMatch(/^Answer ".+" to continue\.$/);
      expect(record.reasons.join(' '), key).not.toMatch(/signed off|flagged/i);
    }
    const id = await w.idOf('E7');
    const e7 = await w.load(id);
    const saved = await saveAnswers(w.deps, bea, id, { viewId: 'governanceDecision', answers: { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-12-23' }, commit: true, expectedVersion: e7.version });
    await runTransition(w.deps, bea, id, { transitionId: 'recordDecision', expectedVersion: saved.version });
    expect((await w.load(id)).stage).toBe('decided');
  });

  it('a job that STARTS when the sample is already in governance does not call the model and adds nothing (the start gate of runRoutingAddsJob)', async () => {
    const w = await seedThenAnswer();
    w.model.release();
    await Promise.all(w.running);
    const id = await w.idOf('E8');
    const calls = w.model.texts.length;
    const def = (await w.deps.definitions.getPublished('itRequest'))!;
    // `submit` is queued again by hand: the real triggers are Send and the reply to "more information", neither of which a governance request has.
    await queueRoutingAddsJob(w.deps, bea.oid, id, def, 'submit');
    await Promise.all(w.running);
    expect(w.model.texts.length).toBe(calls);
    const all = await checks(w.deps, id);
    expect(all).toHaveLength(2);
    expect(all.map((e) => e.detail)).toEqual([expect.objectContaining({ outcome: 'skipped', reason: 'stageChanged', added: 0 }), expect.objectContaining({ outcome: 'skipped', reason: 'stageChanged', added: 0 })]);
    expect((await w.load(id)).domainReviews).toHaveLength(3);
  });

  it('E4 (every routed domain signed, still in domain review): the add IS applied, a fourth review opens, and it blocks Send to governance until that domain signs', async () => {
    const w = await seedThenAnswer();
    const id = await w.idOf('E4');
    const before = await w.load(id);
    expect(before.stage).toBe('domainReview');
    expect(before.domainReviews.map((r) => r.domain).sort()).toEqual(['ai', 'data', 'projectManagement']);
    expect(before.domainReviews.every((r) => r.status === 'signedOff')).toBe(true);

    w.model.release();
    await Promise.all(w.running);

    // Applied: Legal was added by the AI, its review is open and unsigned, the three earlier sign-offs stand.
    const after = await w.load(id);
    expect(after.stage).toBe('domainReview');
    expect(after.domainReviews.map((r) => r.domain).sort()).toEqual(['ai', 'data', 'legal', 'projectManagement']);
    expect(after.domainReviews.find((r) => r.domain === 'legal')).toMatchObject({ status: 'awaiting' });
    expect(after.domainReviews.filter((r) => r.domain !== 'legal').every((r) => r.status === 'signedOff')).toBe(true);
    const [checked] = await checks(w.deps, id);
    expect(checked?.detail).toMatchObject({ outcome: 'added', added: 1, addedDomains: ['legal'] });
    const added = (await w.deps.submissionReader.history(id, { staff: false })).items.filter((e) => e.action === 'routing.aiAdded');
    expect(added).toHaveLength(1);

    // It blocks "Send to governance": the engine refuses it, naming Legal; the Governance page shows the same reason.
    const read = await getSubmission(w.deps, bea, id);
    expect(read.actions.find((a) => a.transitionId === 'toGovernance')).toMatchObject({ allowed: false, reasons: ['Legal has not signed off yet.'] });
    await expect(runTransition(w.deps, bea, id, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: after.version })).rejects.toMatchObject({ code: 'REQUIREMENT_UNMET', message: 'Legal has not signed off yet.' });

    // Legal's reviewer answers and signs; then Send to governance works and the decision can be recorded.
    const driver = new ExampleDriver({ deps: w.deps, clock: new SteppedClock('2026-02-01T00:00:00.000Z'), personas: PERSONAS });
    await driver.answerAndSign(id, 'legal', 'Reviewed: no new contract is needed.');
    await runTransition(w.deps, bea, id, { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: (await w.load(id)).version });
    const governance = await w.load(id);
    expect(governance.stage).toBe('governance');
    const saved = await saveAnswers(w.deps, bea, id, { viewId: 'governanceDecision', answers: { 'gov.body': 'eac', 'gov.decision': 'declined', 'gov.date': '2026-12-23' }, commit: true, expectedVersion: governance.version });
    await runTransition(w.deps, bea, id, { transitionId: 'recordDecision', expectedVersion: saved.version });
    expect((await w.load(id)).stage).toBe('decided');
  });
});
