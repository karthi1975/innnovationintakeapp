import { describe, expect, it } from 'vitest';
import { doorSignOffHash } from '../doors/index.ts';
import { ba, def as baseDef, revLegal, revSec } from './fixture.ts';
import { inReview, legalDoc, mkDef, mkDoors, secIrq, secQuestions, waived } from './doorsFixture.ts';
import { applySignOff, applyTransition, currentAnswersHash, evaluateSignOff, evaluateTransition, reviewStatuses, signOffQuestionIds } from './index.ts';

const ctx = { now: '2026-03-01T00:00:00.000Z', eventId: 'e-1' };
const SEC_DONE = { 'door.sec': 'Done' };

describe('door gating on sign-off', () => {
  const def = mkDef([secQuestions(), secIrq()]);

  it('refuses sign-off while a blocking requirement is incomplete, with reasons in plain words', () => {
    const d = evaluateSignOff(def, inReview(), revSec, 'security', mkDoors());
    expect(d).toEqual({ allowed: false, code: 'REQUIREMENT_UNMET', reasons: ['Security sign-off needs: Security questions answered'] });
  });

  it('applySignOff returns the same refusal and writes nothing', () => {
    const r = applySignOff(def, inReview(), revSec, 'security', {}, ctx, mkDoors());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('REQUIREMENT_UNMET');
  });

  it('a waiver unblocks it', () => {
    const d = evaluateSignOff(def, inReview(), revSec, 'security', mkDoors({ progress: [waived('security.q', 'security')] }));
    expect(d).toEqual({ allowed: true });
  });

  it('completing the requirement unblocks it, and the stored hash is the door hash', () => {
    const doors = mkDoors({}, SEC_DONE);
    const r = applySignOff(def, inReview(), revSec, 'security', {}, ctx, doors);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.submission.domainReviews[0]?.answersHash).toBe(doorSignOffHash(def, inReview(), doors, 'security'));
  });

  it('a requirement that does not block sign-off (IRQ) does not refuse it', () => {
    expect(evaluateSignOff(def, inReview(), revSec, 'security', mkDoors({}, SEC_DONE))).toEqual({ allowed: true });
  });

  it('wrong role stays WRONG_ROLE before any door reason is given', () => {
    const d = evaluateSignOff(def, inReview(), revLegal, 'security', mkDoors());
    expect(d.allowed === false && d.code).toBe('WRONG_ROLE');
  });
});

describe('door gating on a named transition', () => {
  const def = mkDef([secQuestions({ blocks: { signOff: false, transitionIds: [] } }), secIrq()]);
  const signed = () => {
    const doors = mkDoors();
    const r = applySignOff(def, inReview(), revSec, 'security', {}, ctx, doors);
    if (!r.ok) throw new Error('setup');
    return r.submission;
  };

  it('refuses toGovernance while the IRQ is incomplete, naming it', () => {
    const d = evaluateTransition(def, signed(), ba, 'toGovernance', {}, mkDoors());
    expect(d).toEqual({ allowed: false, code: 'REQUIREMENT_UNMET', reasons: ['toGovernance needs: IRQ completed'] });
  });

  it('a waiver unblocks it', () => {
    const d = evaluateTransition(def, signed(), ba, 'toGovernance', {}, mkDoors({ progress: [waived('security.irq', 'security')] }));
    expect(d.allowed).toBe(true);
  });

  it('a completed IRQ unblocks it', () => {
    const progress = [{ requirementId: 'security.irq', domain: 'security', version: 1, externalForm: { statusId: 'completed', by: { oid: 'u', name: 'U' }, at: ctx.now } }];
    expect(evaluateTransition(def, signed(), ba, 'toGovernance', {}, mkDoors({ progress })).allowed).toBe(true);
  });

  it('applyTransition applies the same gate', () => {
    const r = applyTransition(def, signed(), ba, 'toGovernance', {}, ctx, mkDoors());
    expect(r.ok).toBe(false);
  });

  it('the door reasons are added to the existing reasons, not instead of them', () => {
    const d = evaluateTransition(def, inReview(), ba, 'toGovernance', {}, mkDoors());
    expect(d.allowed === false && d.reasons.length).toBe(2);
  });

  it('a transition no requirement names is not gated', () => {
    expect(evaluateTransition(def, inReview(), ba, 'backToAssessment', { reason: 'r' }, mkDoors()).allowed).toBe(true);
  });
});

describe('sign-off staleness is per door (ADR-D12)', () => {
  const def = mkDef([secQuestions(), legalDoc()]);
  const signedBoth = () => {
    const sub = inReview(true);
    const doors = mkDoors({ taggedAttachments: [{ id: 'f1', documentKindId: 'contract', status: 'clean' }] }, SEC_DONE);
    const a = applySignOff(def, sub, revSec, 'security', {}, ctx, doors);
    if (!a.ok) throw new Error('setup security');
    const b = applySignOff(def, a.submission, revLegal, 'legal', {}, ctx, doors);
    if (!b.ok) throw new Error('setup legal');
    return { sub: b.submission, doors };
  };

  it('both are signed off at first', () => {
    const { sub, doors } = signedBoth();
    expect(reviewStatuses(def, sub, doors).map((s) => `${s.domain}:${s.state}`)).toEqual(['security:signedOff', 'legal:signedOff']);
  });

  it("one door's answer change makes only that door's sign-off stale", () => {
    const { sub, doors } = signedBoth();
    const changed = mkDoors({ taggedAttachments: doors.taggedAttachments }, { 'door.sec': 'Changed my mind' });
    expect(reviewStatuses(def, sub, changed).map((s) => `${s.domain}:${s.state}`)).toEqual(['security:stale', 'legal:signedOff']);
  });

  it("another door's tagged file change makes only that door stale", () => {
    const { sub, doors } = signedBoth();
    const changed = mkDoors({ taggedAttachments: [...doors.taggedAttachments, { id: 'f2', documentKindId: 'contract', status: 'clean' }] }, SEC_DONE);
    expect(reviewStatuses(def, sub, changed).map((s) => `${s.domain}:${s.state}`)).toEqual(['security:signedOff', 'legal:stale']);
  });

  it('a request-level answer that both doors cover makes both stale, as today', () => {
    const { sub, doors } = signedBoth();
    const changed = { ...sub, answers: { ...sub.answers, 'fact.a': true } };
    expect(reviewStatuses(def, changed, doors).map((s) => s.state)).toEqual(['stale', 'stale']);
  });

  it('door-scoped questions are left out of the request-level answers hash', () => {
    expect(signOffQuestionIds(def)).not.toContain('door.sec');
    expect(signOffQuestionIds(def)).not.toContain('door.sec2');
    expect(signOffQuestionIds(def)).toContain('fact.a');
  });
});

describe('without door state the engine behaves as before', () => {
  const withReqs = mkDef([secQuestions(), secIrq(), legalDoc()]);

  it('a definition with door requirements but no `doors` argument is not gated', () => {
    expect(evaluateSignOff(withReqs, inReview(), revSec, 'security')).toEqual({ allowed: true });
    expect(evaluateTransition(withReqs, inReview(), ba, 'toGovernance').allowed === false && true).toBe(true); // sign-off still missing: existing reason only
    const d = evaluateTransition(withReqs, inReview(), ba, 'toGovernance');
    expect(d.allowed === false && d.reasons.join(' ')).not.toContain('needs:');
  });

  it('the sign-off hash equals the base hash', () => {
    const sub = inReview();
    const r = applySignOff(withReqs, sub, revSec, 'security', {}, ctx);
    expect(r.ok && r.submission.domainReviews[0]?.answersHash).toBe(currentAnswersHash(withReqs, sub));
    expect(reviewStatuses(baseDef, inReview()).length).toBe(1);
  });

  it('with doors given but no active requirement, the hash is exactly the base hash and nothing goes stale', () => {
    const none = mkDef([]);
    const sub = inReview();
    const r = applySignOff(none, sub, revSec, 'security', {}, ctx);
    if (!r.ok) throw new Error('setup');
    expect(reviewStatuses(none, r.submission, mkDoors()).map((s) => s.state)).toEqual(['signedOff']);
    expect(r.submission.domainReviews[0]?.answersHash).toBe(currentAnswersHash(none, sub));
    const inactive = mkDef([{ ...secQuestions(), status: 'inactive' }]);
    expect(applySignOff(inactive, sub, revSec, 'security', {}, ctx, mkDoors())).toMatchObject({ ok: true });
  });

  it('opening reviews keeps a current sign-off when doors are given and the door has nothing applicable', () => {
    const none = mkDef([]);
    const start = inReview(false, { answers: { ...inReview().answers, 'r3.note': 'note' } });
    const signed = applySignOff(none, start, revSec, 'security', {}, ctx);
    if (!signed.ok) throw new Error('setup');
    const back = { ...signed.submission, stage: 'assessment' };
    const r = applyTransition(none, back, ba, 'sendToDomains', {}, ctx, mkDoors());
    expect(r.ok && r.submission.domainReviews[0]?.status).toBe('signedOff');
  });
});
