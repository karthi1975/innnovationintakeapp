// One domain request type end to end over the real routes (ARCH-domain-request-types T5): Legal from first answer to
// decision, Security's IRQ gate, and who reviews EDW. The people are the made-up test people; no AI is called.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import { beforeEach, describe, expect, it } from 'vitest';
import { syntheticAnswers } from '../../src/local/seed/scenarios/synthetic.ts';
import { apiFor, PEOPLE, ROUND1_COMPLETE, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';

const person = (id: string, name: string, roles: string[]): AuthContext => ({ oid: `oid-${id}`, email: `${id}@example.test`, name, roles });
const TEAM: Record<string, AuthContext> = { ...PEOPLE, eli: person('eli', 'Eli Brandt', ['domain:data']) };

let rt: TestRuntime;
let call: ReturnType<typeof apiFor>;
beforeEach(async () => {
  rt = await buildTestDeps({ people: TEAM });
  call = apiFor(rt.deps);
});

const ok = <T extends ApiResult>(r: T, status = 200): T => {
  if (r.status !== status) throw new Error(`expected ${status}, got ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
};
const versionOf = async (id: string): Promise<number> => (await rt.deps.submissionReader.load(id))!.version;
const idOf = (r: ApiResult): string => (r.body.view ?? r.body.submission).id as string;
const loaded = async (id: string) => (await rt.deps.submissionReader.load(id))!;
const definitionOf = async (typeId: string) => (await rt.deps.definitions.getPublished(typeId))!;

/** The server takes at most 50 answers at a time, so a long form is saved in pieces. Returns the last response. */
const save = async (id: string, who: string, viewId: string, answers: Record<string, AnswerValue>): Promise<ApiResult> => {
  const entries = Object.entries(answers);
  let last: ApiResult = { status: 200, body: {} };
  for (let i = 0; i < entries.length; i += 50) {
    last = await call('submissions.saveAnswers', who, { params: { id }, body: { viewId, answers: Object.fromEntries(entries.slice(i, i + 50)), commit: true, expectedVersion: await versionOf(id) } });
    if (last.status !== 200) return last;
  }
  return last;
};
const confirmRouting = async (id: string) => ok(await call('workspace.routingConfirm', 'bea', { params: { id }, body: { expectedVersion: await versionOf(id) } }));
const move = async (id: string, who: string, transitionId: string, extra: Record<string, unknown> = {}) =>
  call('submissions.transition', who, { params: { id }, body: { transitionId, expectedVersion: await versionOf(id), ...extra } });

/** The requester opens a draft of the type and answers round1 completely with made-up answers. */
async function draftWithRound1(typeId: string, over: Record<string, AnswerValue> = {}): Promise<string> {
  const id = idOf(ok(await call('submissions.create', 'sam', { body: { typeId } }), 201));
  const def = await definitionOf(typeId);
  ok(await save(id, 'sam', 'round1', syntheticAnswers(def, 'round1', { ...ROUND1_COMPLETE, ...over })));
  return id;
}

/** The BA answers round2 with the given facts (everything else made-up). */
async function answerRound2(typeId: string, id: string, facts: Record<string, AnswerValue>): Promise<ApiResult> {
  const def = await definitionOf(typeId);
  return save(id, 'bea', 'round2', syntheticAnswers(def, 'round2', facts));
}

async function legalInTriage(facts: Record<string, AnswerValue>): Promise<string> {
  const id = await draftWithRound1('legal');
  ok(await move(id, 'sam', 'submit'));
  ok(await answerRound2('legal', id, { 'fact.existingServiceScope': false, ...facts }));
  return id;
}

describe('Legal, from first answer to decision', () => {
  it('the requester answers round1 and sends it; it waits in triage for the BA', async () => {
    const id = await draftWithRound1('legal');
    ok(await move(id, 'sam', 'submit'));
    expect(await loaded(id)).toMatchObject({ typeId: 'legal', stage: 'triage', reference: expect.stringMatching(/^LGL-/) });
  });

  it('the requester cannot write round2; the BA can', async () => {
    const id = await draftWithRound1('legal');
    ok(await move(id, 'sam', 'submit'));
    const def = await definitionOf('legal');
    const answers = syntheticAnswers(def, 'round2', { 'fact.existingServiceScope': false, 'fact.hasAgreement': true });
    const body = { viewId: 'round2', answers, commit: true, expectedVersion: await versionOf(id) };
    // The requester owns the request, so the policy answers "not in this stage" (409 WRONG_STAGE); a different requester is a stranger (403).
    const byRequester = await call('submissions.saveAnswers', 'sam', { params: { id }, body });
    expect(byRequester.status).toBe(409);
    expect(byRequester.body.error.code).toBe('WRONG_STAGE');
    expect((await call('submissions.saveAnswers', 'jamie', { params: { id }, body })).status).toBe(403);
    expect(Object.keys((await loaded(id)).answers)).not.toContain('fact.hasAgreement');
    ok(await answerRound2('legal', id, { 'fact.existingServiceScope': false, 'fact.hasAgreement': true }));
  });

  it('when the Legal criterion is not met, sending to domains is refused (409) with the rule reason; a BA override sends it', async () => {
    const id = await legalInTriage({ 'fact.hasAgreement': false });
    const refused = await move(id, 'bea', 'sendToDomains');
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(refused.body.error.message).toMatch(/Route at least 1 domain/);
    expect((await loaded(id)).stage).toBe('triage');
    // The rule's own reason is what the BA reads next to the "not routed" result.
    const rule = (await definitionOf('legal')).routing.rules.find((r) => r.domain === 'legal');
    if (rule?.mode !== 'computed') throw new Error('Legal is a computed rule');
    const row = ok(await call('workspace.routingPreview', 'bea', { params: { id } })).body.rows.find((r: { domain: string }) => r.domain === 'legal');
    expect(row).toMatchObject({ routed: false, computed: 'notRouted' });
    expect(row.reason).toContain(rule.reasonNotRouted);

    ok(
      await call('workspace.routingDecide', 'bea', {
        params: { id, domain: 'legal' },
        body: { kind: 'override', routed: true, reason: 'The BA knows a contract is coming.', expectedVersion: await versionOf(id) },
      }),
    );
    await confirmRouting(id);
    ok(await move(id, 'bea', 'sendToDomains'));
    expect((await loaded(id)).stage).toBe('domainReview');
    expect((await rt.deps.submissionReader.load(id))!.domainReviews.map((r) => r.domain)).toEqual(['legal']);
  });

  it('the Legal reviewer signs off, a Security reviewer cannot, and recording the governance decision ends in decided', async () => {
    const id = await legalInTriage({ 'fact.hasAgreement': true });
    await confirmRouting(id);
    ok(await move(id, 'bea', 'sendToDomains'));
    const reviewVersion = async () => (await rt.deps.submissionReader.load(id))!.domainReviews.find((r) => r.domain === 'legal')!.version ?? 0;

    const security = await call('review.signOff', 'dana', { params: { id, domain: 'legal' }, body: { comment: 'Not mine to sign.', expectedVersion: await reviewVersion() } });
    expect(security.status).toBe(403);
    ok(await call('review.signOff', 'lena', { params: { id, domain: 'legal' }, body: { comment: 'Legal is fine.', expectedVersion: await reviewVersion() } }));

    ok(await move(id, 'bea', 'toGovernance', { governanceBodyId: 'dec' }));
    const def = await definitionOf('legal');
    ok(
      await call('submissions.saveAnswers', 'bea', {
        params: { id },
        body: {
          viewId: 'governanceDecision',
          answers: syntheticAnswers(def, 'governanceDecision', { 'gov.decision': 'approved' }),
          expectedVersion: await versionOf(id),
        },
      }),
    );
    ok(await move(id, 'bea', 'recordDecision'));
    expect((await loaded(id)).stage).toBe('decided');
  });
});

describe('Security', () => {
  it('sending is refused until every required IRQ question is answered', async () => {
    const def = await definitionOf('security');
    const round1 = def.views.find((v) => v.id === 'round1')!;
    const required = round1.questionIds.filter((qid) => def.questions.find((q) => q.id === qid)?.required);
    expect(required.some((qid) => qid.startsWith('irq.'))).toBe(true);

    const id = idOf(ok(await call('submissions.create', 'sam', { body: { typeId: 'security' } }), 201));
    const all = syntheticAnswers(def, 'round1', ROUND1_COMPLETE);
    const missing = required.find((qid) => qid.startsWith('irq.'))!;
    const partial = Object.fromEntries(Object.entries(all).filter(([qid]) => qid !== missing));
    ok(await save(id, 'sam', 'round1', partial));
    const refused = await move(id, 'sam', 'submit');
    expect(refused.status).toBe(409);
    expect((await rt.deps.submissionReader.load(id))!.stage).toBe('draft');

    ok(await save(id, 'sam', 'round1', { [missing]: all[missing]! }));
    ok(await move(id, 'sam', 'submit'));
    expect((await rt.deps.submissionReader.load(id))!.stage).toBe('triage');
  });
});

describe('EDW', () => {
  it('is reviewed by the domain:data role, not by another domain', async () => {
    const id = await draftWithRound1('edw');
    ok(await move(id, 'sam', 'submit'));
    ok(await answerRound2('edw', id, { 'fact.newNonPublicDataAccess': true }));
    await confirmRouting(id);
    ok(await move(id, 'bea', 'sendToDomains'));
    const reviews = (await rt.deps.submissionReader.load(id))!.domainReviews;
    expect(reviews.map((r) => r.domain)).toEqual(['data']);

    const version = reviews[0]!.version ?? 0;
    const body = { comment: 'Data is fine.', expectedVersion: version };
    expect((await call('review.signOff', 'dana', { params: { id, domain: 'data' }, body })).status).toBe(403);
    ok(await call('review.signOff', 'eli', { params: { id, domain: 'data' }, body }));
  });
});
