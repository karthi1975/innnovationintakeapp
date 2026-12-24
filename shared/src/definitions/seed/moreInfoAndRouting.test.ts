// R5 and R11 of the full review (2026-12-23): the reply to "request more information" needs round 1 whole, and an undecided
// routing is never dropped at Send or ignored at governance.
import { describe, expect, it } from 'vitest';
import { viewComplete } from '../../engine/answers/index.ts';
import { computeRouting } from '../../engine/routing/index.ts';
import { evaluateTransition } from '../../engine/workflow/index.ts';
import { ba, makeSub, owner } from '../../engine/workflow/fixture.ts';
import type { AnswerValue, Definition } from '../types.ts';
import { DOMAIN_TYPE_DEFINITIONS, INNOVATION_DEFINITION, IT_REQUEST_DEFINITION, ROUND1_VIEW_ID } from './index.ts';
import { ROUTE } from './itRequestRouting.ts';

const ALL: Definition[] = [INNOVATION_DEFINITION, IT_REQUEST_DEFINITION, ...DOMAIN_TYPE_DEFINITIONS];

/** A complete round 1 of the IT request type, every routing answer a firm No. */
function itRound1(over: Record<string, AnswerValue | null> = {}): Record<string, AnswerValue> {
  const a: Record<string, AnswerValue> = {
    [ROUTE.existingService]: 'yes',
    [ROUTE.agreement]: 'no',
    [ROUTE.newDesign]: 'no',
    [ROUTE.nonPublicData]: 'no',
    [ROUTE.application]: 'no',
    [ROUTE.newProduct]: 'no',
    [ROUTE.usesAI]: 'no',
    [ROUTE.safety]: 'no',
    [ROUTE.effort]: 'le80',
  };
  const round1 = IT_REQUEST_DEFINITION.views.find((v) => v.id === ROUND1_VIEW_ID)!;
  for (const id of round1.questionIds) {
    const q = IT_REQUEST_DEFINITION.questions.find((x) => x.id === id)!;
    if (a[id] !== undefined) continue;
    if (q.type === 'shortText' || q.type === 'longText') a[id] = 'Some plain words here';
    else if (q.type === 'date') a[id] = '2027-01-15';
    else if (q.type === 'approvedSponsor') a[id] = { sponsorId: 'x', displayName: 'A Person', name: 'A Person' } as unknown as AnswerValue;
  }
  for (const [k, v] of Object.entries(over)) {
    if (v === null) delete a[k];
    else a[k] = v;
  }
  return a;
}

describe('R5: the reply to "request more information" needs round 1 whole', () => {
  const waiting = (answers: Record<string, AnswerValue>) =>
    makeSub({
      typeId: 'itRequest',
      stage: 'moreInfo',
      previousStage: 'triage',
      answers: { ...answers, 'info.response': 'I corrected the form.' },
      infoRequest: { message: 'm', askedQuestionIds: [ROUTE.application], followUpIds: [], by: { oid: 'b', name: 'B' }, at: '2026-01-01T00:00:00.000Z' },
    });

  it('a follow-up question of round 1 left blank (the application kinds) blocks the reply and says which one', () => {
    const blank = waiting(itRound1({ [ROUTE.application]: 'yes' }));
    expect(viewComplete(IT_REQUEST_DEFINITION, ROUND1_VIEW_ID, blank.answers).complete).toBe(false);
    const d = evaluateTransition(IT_REQUEST_DEFINITION, blank, owner, 'respondInfo');
    expect(d.allowed).toBe(false);
    if (d.allowed) return;
    expect(d.code).toBe('REQUIREMENT_UNMET');
    expect(d.reasons.join(' ')).toMatch(/type of application work/i);
  });

  it('the same reply is allowed once that question is answered', () => {
    const whole = waiting(itRound1({ [ROUTE.application]: 'yes', [ROUTE.applicationKinds]: { selected: ['newApp'] } }));
    expect(evaluateTransition(IT_REQUEST_DEFINITION, whole, owner, 'respondInfo').allowed).toBe(true);
    // and Applications is routed with its own reason, never the "no application" one
    const routing = computeRouting(IT_REQUEST_DEFINITION, { answers: whole.answers });
    expect(routing.routedDomains).toContain('applications');
  });

  it.each(ALL.map((d) => [d.typeId, d] as const))('%s: respondInfo requires round 1 complete as well as the reply', (_id, def) => {
    const t = def.workflow.transitions.find((x) => x.id === 'respondInfo')!;
    expect(t.requires).toContainEqual({ viewComplete: ROUND1_VIEW_ID });
    expect(def.views.some((v) => v.id === ROUND1_VIEW_ID)).toBe(true);
  });
});

describe('R11: an undecided routing is not dropped at Send and does not pass governance', () => {
  // The IT request type with one domain decided by hand (as Innovation's is): it stays undecided until the coordinator decides.
  const withManual: Definition = (() => {
    const d = structuredClone(IT_REQUEST_DEFINITION);
    d.routing.rules = d.routing.rules.map((r) => (r.domain === 'innovation' ? { domain: 'innovation', mode: 'manual' as const, pass: 1 as const, factIds: [ROUTE.newProduct], notice: 'Decide by hand.', source: 'test' } : r));
    return d;
  })();

  it('Send with a decided domain and an undecided one goes to the coordinator, not straight to the IT domains', () => {
    const sub = makeSub({ typeId: 'itRequest', stage: 'draft', answers: itRound1({ [ROUTE.usesAI]: 'yes' }) });
    expect(computeRouting(withManual, { answers: sub.answers }).routingDetermined).toBe(false);
    expect(evaluateTransition(withManual, sub, owner, 'submit')).toMatchObject({ allowed: true, toStage: 'triage' });
    // settled routing still goes straight on
    expect(evaluateTransition(IT_REQUEST_DEFINITION, sub, owner, 'submit')).toMatchObject({ allowed: true, toStage: 'domainReview' });
  });

  it('the coordinator can still send a settled request on, and not an undecided one', () => {
    const sub = makeSub({ typeId: 'itRequest', stage: 'triage', answers: itRound1({ [ROUTE.usesAI]: 'yes' }) });
    expect(evaluateTransition(withManual, sub, ba, 'sendToDomains')).toMatchObject({ allowed: false });
    const decided = { ...sub, manualDecisions: { innovation: { routed: false, reason: 'Not an invention', by: 'B', at: '2026-01-01T00:00:00.000Z' } } };
    expect(evaluateTransition(withManual, decided, ba, 'sendToDomains').allowed).toBe(true);
  });

  it.each(ALL.map((d) => [d.typeId, d] as const))('%s: toGovernance requires a settled routing', (_id, def) => {
    const t = def.workflow.transitions.find((x) => x.id === 'toGovernance')!;
    expect(t.requires).toContainEqual({ routingDetermined: true });
  });

  it.each(ALL.map((d) => [d.typeId, d] as const))('%s: recordDecision requires a settled routing, and does not need round 1 (no viewComplete added)', (_id, def) => {
    const t = def.workflow.transitions.find((x) => x.id === 'recordDecision')!;
    expect(t.requires).toContainEqual({ routingDetermined: true });
    expect(t.requires.filter((r) => 'viewComplete' in r).map((r) => (r as { viewComplete: string }).viewComplete)).not.toContain(ROUND1_VIEW_ID);
  });

  it('recordDecision is refused in governance while a domain is undecided; the reason says an administrator can decide it', () => {
    const sub = makeSub({ typeId: 'itRequest', stage: 'governance', answers: itRound1({ [ROUTE.usesAI]: 'yes' }) });
    const d = evaluateTransition(withManual, sub, ba, 'recordDecision');
    expect(d.allowed).toBe(false);
    if (d.allowed) return;
    expect(d.reasons.join(' ')).toMatch(/Routing is not settled yet.*An administrator can record the routing decision/);
  });

  it('toGovernance is refused while a domain is undecided, with the routing reason', () => {
    const sub = makeSub({ typeId: 'itRequest', stage: 'domainReview', answers: itRound1({ [ROUTE.usesAI]: 'yes' }) });
    const d = evaluateTransition(withManual, sub, ba, 'toGovernance');
    expect(d.allowed).toBe(false);
    if (d.allowed) return;
    expect(d.reasons.join(' ')).toMatch(/Routing is not settled yet/);
  });
});
