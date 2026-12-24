import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  allRoutedSignedOff,
  applySignOff,
  applyTransition,
  applyUndo,
  applyWithdrawSignOff,
  currentAnswersHash,
  evaluateSignOff,
  evaluateTransition,
  evaluateUndo,
  evaluateWithdrawSignOff,
  type TransitionDecision,
  type WorkflowSubmission,
} from './index.ts';
import { admin, ba, ba2, def, ev, GOV, makeSub, otherSubmitter, owner, revLegal, revSec, ROUND1, ROUND2, ROUND3 } from './fixture.ts';

const NOW = '2026-02-01T00:00:00.000Z';
const ctx = { now: NOW, eventId: 'evt-1', reference: 'INN-2026-0001' };

const refused = (d: TransitionDecision) => {
  if (d.allowed) throw new Error('expected a refusal');
  return d;
};

const inAssessment = (patch: Partial<WorkflowSubmission> = {}) =>
  makeSub({ stage: 'assessment', answers: { ...ROUND1, ...ROUND2, ...ROUND3 }, ...patch });

const signed = (domain: string, sub: WorkflowSubmission, oid: string) => ({
  domain,
  status: 'signedOff' as const,
  openedAt: NOW,
  signedOffBy: `Name ${oid}`,
  signedOffByOid: oid,
  signedOffAt: NOW,
  answersHash: currentAnswersHash(def, sub),
});

const inDomainReview = (patch: Partial<WorkflowSubmission> = {}) => {
  const base = makeSub({ stage: 'domainReview', answers: { ...ROUND1, ...ROUND2, ...ROUND3 }, ...patch });
  return base;
};

describe('evaluateTransition: role, stage, reason, requirements', () => {
  it('submit: owner of a complete draft is allowed', () => {
    const d = evaluateTransition(def, makeSub(), owner, 'submit');
    expect(d).toMatchObject({ allowed: true, toStage: 'triage' });
  });

  it('wrong role: another person, a BA, a reviewer and nobody are refused with WRONG_ROLE and reasons', () => {
    for (const actor of [otherSubmitter, ba, revSec, admin]) {
      const r = refused(evaluateTransition(def, makeSub(), actor, 'submit'));
      expect(r.code).toBe('WRONG_ROLE');
      expect(r.reasons.length).toBeGreaterThan(0);
    }
  });

  it('wrong stage is WRONG_STAGE and names the stage', () => {
    const r = refused(evaluateTransition(def, makeSub({ stage: 'triage' }), owner, 'submit'));
    expect(r.code).toBe('WRONG_STAGE');
    expect(r.reasons.join(' ')).toMatch(/triage/i);
  });

  it('an unknown transition is refused, not thrown', () => {
    expect(refused(evaluateTransition(def, makeSub(), owner, 'nope')).code).toBe('WRONG_STAGE');
  });

  it('missing data is REQUIREMENT_UNMET with the missing question named', () => {
    const r = refused(evaluateTransition(def, makeSub({ answers: { 'basics.usesAI': true } }), owner, 'submit'));
    expect(r.code).toBe('REQUIREMENT_UNMET');
    expect(r.reasons.join(' ')).toContain('Label of basics.title');
  });

  it('role is checked before stage, stage before requirements', () => {
    const r = refused(evaluateTransition(def, makeSub({ stage: 'triage', answers: {} }), ba, 'submit'));
    expect(r.code).toBe('WRONG_ROLE');
    const s = refused(evaluateTransition(def, makeSub({ stage: 'triage', answers: {} }), owner, 'submit'));
    expect(s.code).toBe('WRONG_STAGE');
  });

  it('required reason: blank and whitespace are REASON_REQUIRED; text is accepted', () => {
    const sub = inAssessment();
    for (const reason of [undefined, '', '   ']) {
      const r = refused(evaluateTransition(def, sub, ba, 'requestInfo', { reason }));
      expect(r.code).toBe('REASON_REQUIRED');
      expect(r.reasons.length).toBeGreaterThan(0);
    }
    expect(evaluateTransition(def, sub, ba, 'requestInfo', { reason: 'Need more' }).allowed).toBe(true);
  });

  it('optional and none reasons never block', () => {
    expect(evaluateTransition(def, makeSub(), owner, 'withdraw').allowed).toBe(true);
    expect(evaluateTransition(def, makeSub(), owner, 'submit', { reason: undefined }).allowed).toBe(true);
  });

  it('reopen is admin only', () => {
    const sub = makeSub({ stage: 'decided' });
    expect(refused(evaluateTransition(def, sub, ba, 'reopen', { reason: 'x' })).code).toBe('WRONG_ROLE');
    expect(evaluateTransition(def, sub, admin, 'reopen', { reason: 'x' }).allowed).toBe(true);
  });

  it('startAssessment needs round 2 complete', () => {
    const sub = makeSub({ stage: 'triage', answers: { ...ROUND1 } });
    expect(refused(evaluateTransition(def, sub, ba, 'startAssessment')).code).toBe('REQUIREMENT_UNMET');
    expect(evaluateTransition(def, { ...sub, answers: { ...ROUND1, ...ROUND2 } }, ba, 'startAssessment').allowed).toBe(true);
  });

  it('respondInfo goes back to the previous stage and needs the sent follow-ups answered', () => {
    const base = makeSub({
      stage: 'moreInfo',
      previousStage: 'assessment',
      answers: { ...ROUND1, 'info.response': 'ok' },
      followUps: [{ id: 'fu.1', label: 'Q?', type: 'longText', status: 'sent' }],
    });
    const r = refused(evaluateTransition(def, base, owner, 'respondInfo'));
    expect(r.code).toBe('REQUIREMENT_UNMET');
    expect(r.reasons.join(' ')).toContain('Q?');
    const answered = { ...base, answers: { ...base.answers, 'fu.1': 'yes' } };
    expect(evaluateTransition(def, answered, owner, 'respondInfo')).toMatchObject({ allowed: true, toStage: 'assessment' });
    const cannot = { ...base, answers: { ...base.answers, 'fu.1': { cannotAnswer: true as const } } };
    expect(evaluateTransition(def, cannot as unknown as WorkflowSubmission, owner, 'respondInfo').allowed).toBe(true);
  });

  it('follow-ups that are only approved or withdrawn do not block respondInfo', () => {
    const sub = makeSub({
      stage: 'moreInfo',
      previousStage: 'triage',
      answers: { ...ROUND1, 'info.response': 'ok' },
      followUps: [
        { id: 'fu.1', label: 'A', type: 'longText', status: 'approved' },
        { id: 'fu.2', label: 'B', type: 'longText', status: 'withdrawn' },
      ],
    });
    expect(evaluateTransition(def, sub, owner, 'respondInfo').allowed).toBe(true);
  });

  it('respondInfo without a previous stage is refused', () => {
    const sub = makeSub({ stage: 'moreInfo', answers: { ...ROUND1, 'info.response': 'ok' } });
    expect(refused(evaluateTransition(def, sub, owner, 'respondInfo')).code).toBe('REQUIREMENT_UNMET');
  });
});

describe('sendToDomains: routing requirements', () => {
  it('blocks while routing is undetermined and names it', () => {
    const sub = inAssessment({ answers: { ...ROUND1, ...ROUND2, ...ROUND3, 'basics.usesAI': undefined as never } });
    const r = refused(evaluateTransition(def, sub, ba, 'sendToDomains'));
    expect(r.code).toBe('REQUIREMENT_UNMET');
  });

  it('blocks with zero routed domains', () => {
    const sub = inAssessment({ answers: { ...ROUND1, 'basics.usesAI': false, ...ROUND2, ...ROUND3 } });
    const r = refused(evaluateTransition(def, sub, ba, 'sendToDomains'));
    expect(r.reasons.join(' ')).toMatch(/at least 1/i);
  });

  it('allowed with a routed domain; an open misroute flag does not block this transition', () => {
    const sub = inAssessment({
      misrouteFlags: [{ id: 'f', domain: 'security', reason: 'r', by: { oid: 'x', name: 'x' }, at: NOW, status: 'open' }],
    });
    expect(evaluateTransition(def, sub, ba, 'sendToDomains').allowed).toBe(true);
  });

  it('applying it computes routing and opens one awaiting review per routed domain', () => {
    const sub = inAssessment({ answers: { ...ROUND1, 'basics.involvesPHI': true, ...ROUND2, ...ROUND3 } });
    const out = applyTransition(def, sub, ba, 'sendToDomains', {}, ctx);
    if (!out.ok) throw new Error(out.reasons.join());
    expect(out.submission.stage).toBe('domainReview');
    expect(out.submission.previousStage).toBe('assessment');
    expect(out.submission.stageEnteredAt).toBe(NOW);
    expect(out.submission.routing?.results.length).toBe(2);
    expect(out.submission.domainReviews.map((r) => [r.domain, r.status]).sort()).toEqual([
      ['legal', 'awaiting'],
      ['security', 'awaiting'],
    ]);
    expect(out.event).toMatchObject({ id: 'evt-1', action: 'sendToDomains', fromStage: 'assessment', toStage: 'domainReview', visibility: 'all' });
    expect(sub.stage).toBe('assessment');
  });

  it('re-sending keeps a current sign-off and marks a stale one needsReReview', () => {
    const base = inAssessment({ answers: { ...ROUND1, 'basics.involvesPHI': true, ...ROUND2, ...ROUND3 } });
    const withReviews = {
      ...base,
      domainReviews: [signed('security', base, 'u-sec'), { ...signed('legal', base, 'u-legal'), answersHash: 'old' }],
    };
    const out = applyTransition(def, withReviews, ba, 'sendToDomains', {}, ctx);
    if (!out.ok) throw new Error('x');
    const by = Object.fromEntries(out.submission.domainReviews.map((r) => [r.domain, r.status]));
    expect(by).toEqual({ security: 'signedOff', legal: 'needsReReview' });
  });
});

describe('recomputing routing keeps the checks the requester kept (R8)', () => {
  it('sendToDomains carries routing.checkKept (dismissed or not) into the new routing record', () => {
    const checkKept = [
      { questionId: 'basics.usesAI', phrase: 'patient data', answer: 'no', at: NOW },
      { questionId: 'basics.involvesPHI', phrase: 'names', answer: 'no', at: NOW, dismissedAt: NOW },
    ];
    const sub = inAssessment({ routing: { results: [], computedAt: NOW, checkKept } });
    const out = applyTransition(def, sub, ba, 'sendToDomains', {}, ctx);
    if (!out.ok) throw new Error(out.reasons.join());
    expect(out.submission.routing?.checkKept).toEqual(checkKept);
    expect(out.submission.routing?.results.length).toBeGreaterThan(0);
  });

  it('a request with no kept checks gets none', () => {
    const out = applyTransition(def, inAssessment(), ba, 'sendToDomains', {}, ctx);
    if (!out.ok) throw new Error(out.reasons.join());
    expect(out.submission.routing).not.toHaveProperty('checkKept');
  });
});

describe('re-sending drops a domain that is no longer routed (R3)', () => {
  const reviewOf = (domain: string, extra: object = {}) => ({ domain, status: 'awaiting' as const, openedAt: '2026-01-10T00:00:00.000Z', ...extra });

  it('keeps the dropped domain\'s review, closed, so it cannot come back open on load', () => {
    const sub = inAssessment({ domainReviews: [reviewOf('security'), reviewOf('legal')] });
    const out = applyTransition(def, sub, ba, 'sendToDomains', {}, ctx);
    if (!out.ok) throw new Error(out.reasons.join());
    const by = Object.fromEntries(out.submission.domainReviews.map((r) => [r.domain, r.closedAt]));
    expect(by).toEqual({ security: undefined, legal: NOW });
  });

  it('keeps the first closing time of a review that was already closed', () => {
    const sub = inAssessment({ domainReviews: [reviewOf('security'), reviewOf('legal', { closedAt: '2026-01-20T00:00:00.000Z' })] });
    const out = applyTransition(def, sub, ba, 'sendToDomains', {}, ctx);
    if (!out.ok) throw new Error(out.reasons.join());
    expect(out.submission.domainReviews.find((r) => r.domain === 'legal')?.closedAt).toBe('2026-01-20T00:00:00.000Z');
  });

  it('a domain routed again has its closed review reopened', () => {
    const sub = inAssessment({ domainReviews: [reviewOf('security', { closedAt: '2026-01-20T00:00:00.000Z' })] });
    const out = applyTransition(def, sub, ba, 'sendToDomains', {}, ctx);
    if (!out.ok) throw new Error(out.reasons.join());
    expect(out.submission.domainReviews.find((r) => r.domain === 'security')?.closedAt).toBeUndefined();
  });

  it('a stored open review of a domain the routing does not include cannot be signed off', () => {
    const sent = applyTransition(def, inAssessment(), ba, 'sendToDomains', {}, ctx);
    if (!sent.ok) throw new Error('x');
    const orphan = { ...sent.submission, domainReviews: [...sent.submission.domainReviews, reviewOf('legal')] };
    const d = evaluateSignOff(def, orphan, revLegal, 'legal');
    expect(d.allowed).toBe(false);
    expect(evaluateSignOff(def, orphan, revSec, 'security').allowed).toBe(true);
  });
});

describe('sign-offs, stale hash, governance gating', () => {
  const routedBoth = (patch: Partial<WorkflowSubmission> = {}) =>
    inDomainReview({ answers: { ...ROUND1, 'basics.involvesPHI': true, ...ROUND2, ...ROUND3 }, ...patch });

  it('blocks toGovernance until every routed domain has signed off', () => {
    const sub = routedBoth();
    const withSec = { ...sub, domainReviews: [signed('security', sub, 'u-sec')] };
    const r = refused(evaluateTransition(def, withSec, ba, 'toGovernance'));
    expect(r.code).toBe('REQUIREMENT_UNMET');
    expect(r.reasons.join(' ')).toContain('Legal');
    const both = { ...sub, domainReviews: [signed('security', sub, 'u-sec'), signed('legal', sub, 'u-legal')] };
    expect(evaluateTransition(def, both, ba, 'toGovernance').allowed).toBe(true);
  });

  it('a stale sign-off blocks governance and says so', () => {
    const sub = routedBoth();
    const reviews = [signed('security', sub, 'u-sec'), signed('legal', sub, 'u-legal')];
    const changed = { ...sub, domainReviews: reviews, answers: { ...sub.answers, 'r3.note': 'changed after sign-off' } };
    expect(allRoutedSignedOff(def, changed).ok).toBe(false);
    const r = refused(evaluateTransition(def, changed, ba, 'toGovernance'));
    expect(r.reasons.join(' ')).toMatch(/needs another look|changed/i);
  });

  it('a hidden answer changing does not make a sign-off stale, but a visible one does', () => {
    const sub = routedBoth();
    const reviews = [signed('security', sub, 'u-sec'), signed('legal', sub, 'u-legal')];
    const withHidden = { ...sub, domainReviews: reviews, answers: { ...sub.answers, 'gov.conditions': 'typed while hidden' } };
    expect(allRoutedSignedOff(def, withHidden).ok).toBe(true);
  });

  it('writing the governance decision does not make sign-offs stale', () => {
    const sub = routedBoth({ stage: 'governance' });
    const reviews = [signed('security', sub, 'u-sec'), signed('legal', sub, 'u-legal')];
    const decided = { ...sub, domainReviews: reviews, answers: { ...sub.answers, ...GOV } };
    expect(evaluateTransition(def, decided, ba, 'recordDecision').allowed).toBe(true);
  });

  it('a routed domain without an opened review blocks', () => {
    const sub = routedBoth();
    const r = allRoutedSignedOff(def, { ...sub, domainReviews: [signed('security', sub, 'u-sec')] });
    expect(r.ok).toBe(false);
  });

  describe('the message for a domain without a review says who can fix it (C4)', () => {
    const stored = (finals: Record<string, boolean | null>) =>
      ({ results: Object.entries(finals).map(([domain, final]) => ({ domain, final })), computedAt: NOW }) as unknown as NonNullable<WorkflowSubmission['routing']>;
    const reasonsFor = (sub: WorkflowSubmission) => allRoutedSignedOff(def, { ...sub, domainReviews: [signed('security', sub, 'u-sec')] }).reasons.join(' ');

    it('a routing choice that is not confirmed names the administrator', () => {
      const sub = routedBoth();
      const text = reasonsFor({ ...sub, routing: stored({ security: true, legal: null }) });
      expect(text).toContain('Legal has not been asked to review this request yet');
      expect(text).toMatch(/administrator has to clear or change it/);
    });

    it('a domain that is published but has no review keeps the old message', () => {
      const sub = routedBoth();
      const text = reasonsFor({ ...sub, routing: stored({ security: true, legal: true }) });
      expect(text).toBe('Legal has not been asked to review this request yet.');
    });

    it('with no stored routing yet the old message stays', () => {
      const text = reasonsFor(routedBoth());
      expect(text).toBe('Legal has not been asked to review this request yet.');
    });
  });

  it('an open misroute flag blocks toGovernance and recordDecision (D-46); a resolved one does not', () => {
    const sub = routedBoth();
    const reviews = [signed('security', sub, 'u-sec'), signed('legal', sub, 'u-legal')];
    const open = { id: 'f', domain: 'legal', reason: 'r', by: { oid: 'x', name: 'x' }, at: NOW, status: 'open' as const };
    const withFlag = { ...sub, domainReviews: reviews, misrouteFlags: [open] };
    expect(refused(evaluateTransition(def, withFlag, ba, 'toGovernance')).reasons.join(' ')).toMatch(/misroute/i);
    const gov = { ...withFlag, stage: 'governance', answers: { ...sub.answers, ...GOV } };
    expect(refused(evaluateTransition(def, gov, ba, 'recordDecision')).code).toBe('REQUIREMENT_UNMET');
    const resolved = { ...gov, misrouteFlags: [{ ...open, status: 'resolved' as const }] };
    expect(evaluateTransition(def, resolved, ba, 'recordDecision').allowed).toBe(true);
  });

  // The fixture's `gov.conditions` is a made-up question that is shown, and so required, only for one made-up outcome. The seeded
  // definitions have no such question since D-90; this proves the engine still asks for a conditional question when a definition has one.
  it('recordDecision requires a decision-view question that a chosen outcome makes visible, and closes reviews', () => {
    const sub = routedBoth({ stage: 'governance' });
    const reviews = [signed('security', sub, 'u-sec'), signed('legal', sub, 'u-legal')];
    const noCond = { ...sub, domainReviews: reviews, answers: { ...sub.answers, ...GOV, 'gov.decision': 'conditions' } };
    const r = refused(evaluateTransition(def, noCond, ba, 'recordDecision'));
    expect(r.reasons.join(' ')).toContain('Label of gov.conditions');
    const ok = { ...noCond, answers: { ...noCond.answers, 'gov.conditions': 'Do X' } };
    const out = applyTransition(def, ok, admin, 'recordDecision', {}, ctx);
    if (!out.ok) throw new Error(out.reasons.join());
    expect(out.submission.stage).toBe('decided');
    expect(out.submission.domainReviews.every((r) => r.closedAt === NOW)).toBe(true);
  });

  describe('evaluateSignOff / applySignOff', () => {
    const sub = routedBoth({ domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: NOW }, { domain: 'legal', status: 'awaiting', openedAt: NOW }] });

    it('a reviewer of that domain signs off; hash and stamp are recorded', () => {
      expect(evaluateSignOff(def, sub, revSec, 'security').allowed).toBe(true);
      const out = applySignOff(def, sub, revSec, 'security', { comment: 'fine' }, ctx);
      if (!out.ok) throw new Error('x');
      const r = out.submission.domainReviews.find((x) => x.domain === 'security')!;
      expect(r).toMatchObject({ status: 'signedOff', signedOffBy: revSec.name, signedOffByOid: revSec.oid, comment: 'fine', answersHash: currentAnswersHash(def, sub) });
      expect(out.event).toMatchObject({ action: 'signOff', domain: 'security', visibility: 'all' });
    });

    it('the other domain, a BA and an admin are refused with WRONG_ROLE', () => {
      for (const a of [revLegal, ba, admin, owner]) {
        const d = evaluateSignOff(def, sub, a, 'security');
        expect(d.allowed === false && d.code).toBe('WRONG_ROLE');
      }
    });

    it('outside signOffOpen stages it is WRONG_STAGE', () => {
      const d = evaluateSignOff(def, { ...sub, stage: 'assessment' }, revSec, 'security');
      expect(d.allowed === false && d.code).toBe('WRONG_STAGE');
    });

    it('a domain without an opened review is refused', () => {
      const d = evaluateSignOff(def, { ...sub, domainReviews: [] }, revSec, 'security');
      expect(d.allowed === false && d.code).toBe('REQUIREMENT_UNMET');
    });

    it('a stale sign-off can be given again, a current one cannot', () => {
      const cur = { ...sub, domainReviews: [signed('security', sub, 'u-sec')] };
      const d = evaluateSignOff(def, cur, revSec, 'security');
      expect(d.allowed === false && d.code).toBe('REQUIREMENT_UNMET');
      const stale = { ...cur, answers: { ...cur.answers, 'r3.note': 'new' } };
      expect(evaluateSignOff(def, stale, revSec, 'security').allowed).toBe(true);
    });
  });

  describe('withdrawing a sign-off (D-27)', () => {
    const base = routedBoth();
    const sub = { ...base, domainReviews: [signed('security', base, 'u-sec')] };

    it('needs the same reviewer, a reason, and an open sign-off stage', () => {
      expect(evaluateWithdrawSignOff(def, sub, revSec, 'security', { reason: 'Found an issue' }).allowed).toBe(true);
      const noReason = evaluateWithdrawSignOff(def, sub, revSec, 'security', { reason: ' ' });
      expect(noReason.allowed === false && noReason.code).toBe('REASON_REQUIRED');
      const otherReviewer = evaluateWithdrawSignOff(def, sub, { ...revSec, oid: 'someone-else' }, 'security', { reason: 'x' });
      expect(otherReviewer.allowed === false && otherReviewer.code).toBe('WRONG_ROLE');
      const decided = evaluateWithdrawSignOff(def, { ...sub, stage: 'decided' }, revSec, 'security', { reason: 'x' });
      expect(decided.allowed === false && decided.code).toBe('WRONG_STAGE');
    });

    it('is still possible in governance, and reopens the review with the reason recorded', () => {
      const gov = { ...sub, stage: 'governance' };
      const out = applyWithdrawSignOff(def, gov, revSec, 'security', { reason: 'Found an issue' }, ctx);
      if (!out.ok) throw new Error('x');
      const r = out.submission.domainReviews[0]!;
      expect(r.status).toBe('awaiting');
      expect(r.withdrawal).toMatchObject({ reason: 'Found an issue' });
      expect(r.signedOffAt).toBeUndefined();
      expect(out.event).toMatchObject({ action: 'withdrawSignOff', reason: 'Found an issue', domain: 'security' });
      expect(refused(evaluateTransition(def, out.submission, ba, 'recordDecision')).code).toBeDefined();
    });
  });
});

describe('undo (D-26)', () => {
  const doRequestInfo = () => {
    const sub = inAssessment();
    const out = applyTransition(def, sub, ba, 'requestInfo', { reason: 'Need data' }, ctx);
    if (!out.ok) throw new Error('x');
    return { before: sub, after: out.submission, event: out.event };
  };

  it('the same actor, with a reason, while the event is the latest, may undo', () => {
    const { after, event } = doRequestInfo();
    expect(evaluateUndo(def, after, ba, [event], { reason: 'Mistake' }).allowed).toBe(true);
    const out = applyUndo(def, after, ba, [event], { reason: 'Mistake' }, { ...ctx, eventId: 'evt-2' });
    if (!out.ok) throw new Error(out.reasons.join());
    expect(out.submission.stage).toBe('assessment');
    expect(out.submission.previousStage).toBeUndefined();
    expect(out.event).toMatchObject({ action: 'undo', reason: 'Mistake', fromStage: 'moreInfo', toStage: 'assessment' });
    expect(out.event.detail).toMatchObject({ undoes: 'evt-1' });
  });

  it('a different actor is refused (WRONG_ROLE), even another BA or an admin', () => {
    const { after, event } = doRequestInfo();
    for (const a of [ba2, admin]) {
      const d = evaluateUndo(def, after, a, [event], { reason: 'x' });
      expect(d.allowed === false && d.code).toBe('WRONG_ROLE');
    }
  });

  it('no reason: REASON_REQUIRED', () => {
    const { after, event } = doRequestInfo();
    for (const reason of [undefined, '', '  ']) {
      const d = evaluateUndo(def, after, ba, [event], { reason });
      expect(d.allowed === false && d.code).toBe('REASON_REQUIRED');
    }
  });

  it('any later event blocks it, including a later undo', () => {
    const { after, event } = doRequestInfo();
    const later = ev({ id: 'e9', at: '2026-03-01T00:00:00.000Z', action: 'saveAnswers', actor: { oid: owner.oid, name: owner.name } });
    const d = evaluateUndo(def, after, ba, [event, later], { reason: 'x' });
    expect(d.allowed === false && d.code).toBe('REQUIREMENT_UNMET');
    expect(d.allowed === false && d.reasons.join(' ')).toMatch(/later/i);
    const out = applyUndo(def, after, ba, [event], { reason: 'x' }, { ...ctx, eventId: 'evt-2' });
    if (!out.ok) throw new Error('x');
    const again = evaluateUndo(def, out.submission, ba, [event, out.event], { reason: 'y' });
    expect(again.allowed).toBe(false);
  });

  it('event order is by time, not by array position', () => {
    const { after, event } = doRequestInfo();
    const later = ev({ id: 'e9', at: '2027-01-01T00:00:00.000Z', action: 'saveAnswers' });
    expect(evaluateUndo(def, after, ba, [later, event], { reason: 'x' }).allowed).toBe(false);
  });

  it('only undoable transitions: submit and sendToDomains cannot be undone', () => {
    const out = applyTransition(def, makeSub(), owner, 'submit', {}, ctx);
    if (!out.ok) throw new Error('x');
    const d = evaluateUndo(def, out.submission, owner, [out.event], { reason: 'x' });
    expect(d.allowed === false && d.code).toBe('REQUIREMENT_UNMET');
  });

  it('startAssessment is undone with its routing result removed', () => {
    const sub = makeSub({ stage: 'triage', answers: { ...ROUND1, ...ROUND2 } });
    const out = applyTransition(def, sub, ba, 'startAssessment', {}, ctx);
    if (!out.ok) throw new Error('x');
    expect(out.submission.routing).toBeDefined();
    const undone = applyUndo(def, out.submission, ba, [out.event], { reason: 'oops' }, { ...ctx, eventId: 'evt-2' });
    if (!undone.ok) throw new Error('x');
    expect(undone.submission.stage).toBe('triage');
    expect(undone.submission.routing).toBeUndefined();
  });

  it('nothing to undo, or a request that has moved on, is refused', () => {
    const { after } = doRequestInfo();
    expect(evaluateUndo(def, after, ba, [], { reason: 'x' }).allowed).toBe(false);
    const { event } = doRequestInfo();
    expect(evaluateUndo(def, { ...after, stage: 'assessment' }, ba, [event], { reason: 'x' }).allowed).toBe(false);
  });

  it('a person who lost the role cannot undo their own event', () => {
    const { after, event } = doRequestInfo();
    const d = evaluateUndo(def, after, { ...ba, roles: [] }, [event], { reason: 'x' });
    expect(d.allowed === false && d.code).toBe('WRONG_ROLE');
  });
});

describe('properties', () => {
  const stageIds = def.workflow.stages.map((s) => s.id);
  const tIds = def.workflow.transitions.map((t) => t.id);
  it('an allowed transition is always from a listed stage and run by a listed role', () => {
    const actors = [owner, otherSubmitter, ba, admin, revSec];
    fc.assert(
      fc.property(fc.constantFrom(...stageIds), fc.constantFrom(...tIds), fc.constantFrom(...actors), fc.string(), (stage, tid, actor, reason) => {
        const sub = makeSub({ stage, previousStage: 'triage', answers: { ...ROUND1, ...ROUND2, ...ROUND3, ...GOV, 'info.response': 'x' } });
        const d = evaluateTransition(def, sub, actor, tid, { reason });
        const t = def.workflow.transitions.find((x) => x.id === tid)!;
        if (d.allowed) {
          expect(t.from).toContain(stage);
          const holds = t.roles.some((r) => (r === 'submitter' ? actor.oid === owner.oid : actor.roles.includes(r)));
          expect(holds).toBe(true);
        } else {
          expect(d.reasons.length).toBeGreaterThan(0);
        }
      }),
    );
  });
});
