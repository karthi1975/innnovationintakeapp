import { describe, expect, it } from 'vitest';
import type { Definition, Transition } from '../../definitions/types.ts';
import { applyTransition, evaluateTransition } from './index.ts';
import { def as base, makeSub, owner } from './fixture.ts';

const ctx = { now: '2026-02-01T00:00:00.000Z', eventId: 'evt-1', reference: 'INN-2026-0001' };

// submit: draft -> triage, or -> domainReview when at least one domain is routed (computed from the answers).
const withBranches = (branches?: Transition['branches'], effects: Transition['effects'] = ['assignReference', 'computeRouting', 'openDomainReviews']): Definition => ({
  ...base,
  workflow: {
    ...base.workflow,
    transitions: base.workflow.transitions.map((t) => (t.id === 'submit' ? { ...t, effects, ...(branches ? { branches } : {}) } : t)),
  },
});

const toReview: Transition['branches'] = [{ requires: [{ minRoutedDomains: 1 }], to: 'domainReview' }];

describe('transition branches', () => {
  it('lands on the first branch whose requirements hold after routing is computed', () => {
    const d = evaluateTransition(withBranches(toReview), makeSub(), owner, 'submit');
    expect(d).toMatchObject({ allowed: true, toStage: 'domainReview' });
  });

  it('applyTransition moves the request to the branch stage, opens its reviews and records it in history', () => {
    const r = applyTransition(withBranches(toReview), makeSub(), owner, 'submit', {}, ctx);
    if (!r.ok) throw new Error('expected ok');
    expect(r.submission.stage).toBe('domainReview');
    expect(r.submission.domainReviews.map((x) => x.domain)).toEqual(['security']);
    expect(r.event.toStage).toBe('domainReview');
  });

  it('falls back to `to` when no branch holds', () => {
    const none = makeSub({ answers: { 'basics.title': 'A title', 'basics.usesAI': false, 'basics.involvesPHI': false } });
    const r = applyTransition(withBranches(toReview), none, owner, 'submit', {}, ctx);
    if (!r.ok) throw new Error('expected ok');
    expect(r.submission.stage).toBe('triage');
    expect(r.submission.domainReviews).toEqual([]);
  });

  it('takes the first matching branch, in order', () => {
    const order: Transition['branches'] = [
      { requires: [{ minRoutedDomains: 2 }], to: 'governance' },
      { requires: [{ minRoutedDomains: 1 }], to: 'domainReview' },
    ];
    const both = makeSub({ answers: { 'basics.title': 'A title', 'basics.usesAI': true, 'basics.involvesPHI': true } });
    expect(evaluateTransition(withBranches(order), both, owner, 'submit')).toMatchObject({ toStage: 'governance' });
    expect(evaluateTransition(withBranches(order), makeSub(), owner, 'submit')).toMatchObject({ toStage: 'domainReview' });
  });

  it('a transition without branches behaves as before', () => {
    expect(evaluateTransition(withBranches(undefined), makeSub(), owner, 'submit')).toMatchObject({ allowed: true, toStage: 'triage' });
    expect(evaluateTransition(base, makeSub(), owner, 'submit')).toMatchObject({ allowed: true, toStage: 'triage' });
  });
});
