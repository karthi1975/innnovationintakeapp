import { describe, expect, it } from 'vitest';
import { admin, ba, def, otherSubmitter, owner, revLegal, revSec } from '../engine/workflow/fixture.ts';
import { can, canShowSimilarCandidate, RETRIEVAL_POLICY_ACTIONS, type PolicyContext, type PolicySubmission } from './index.ts';

const sub = (extra: Partial<PolicySubmission> = {}): PolicySubmission => ({
  stage: 'domainReview',
  stageEnteredAt: '2026-01-01T00:00:00.000Z',
  submitter: { oid: owner.oid },
  domainReviews: [{ domain: 'security' }],
  ...extra,
});
const ctx = (extra: Partial<PolicyContext> = {}): PolicyContext => ({ def, submission: sub(), domain: 'security', ...extra });
const code = (d: ReturnType<typeof can>) => (d.allowed ? 'allowed' : d.code);

describe('similar past requests: who may ask', () => {
  it('lists exactly the four actions', () => {
    expect([...RETRIEVAL_POLICY_ACTIONS]).toEqual(['similarRequests', 'similarForDomain', 'dismissSimilar', 'rebuildIndex']);
  });

  it('a requester gets nothing, on their own request or another one', () => {
    for (const a of ['similarRequests', 'similarForDomain', 'dismissSimilar', 'rebuildIndex'] as const) {
      expect(code(can(a, owner, ctx())), a).toBe('FORBIDDEN');
      expect(code(can(a, otherSubmitter, ctx())), a).toBe('FORBIDDEN');
    }
  });

  it('a reviewer of a domain the request is not routed to is denied, even with a matching domain in the context', () => {
    expect(code(can('similarForDomain', revLegal, ctx({ domain: 'legal' })))).toBe('FORBIDDEN');
    expect(code(can('similarForDomain', revLegal, ctx({ domain: 'security' })))).toBe('FORBIDDEN');
    expect(code(can('dismissSimilar', revLegal, ctx({ domain: 'legal' })))).toBe('FORBIDDEN');
  });

  it('a reviewer of a routed domain is denied the coordinator list but may use the domain view', () => {
    expect(code(can('similarRequests', revSec, ctx()))).toBe('FORBIDDEN');
    expect(can('similarForDomain', revSec, ctx()).allowed).toBe(true);
    expect(can('dismissSimilar', revSec, ctx()).allowed).toBe(true);
  });

  it('a reviewer whose review was removed is denied', () => {
    const removed = sub({ domainReviews: [{ domain: 'security', closedAt: '2026-01-02T00:00:00.000Z' }], routing: { results: [{ domain: 'security', final: false }] } });
    expect(code(can('similarForDomain', revSec, ctx({ submission: removed })))).toBe('FORBIDDEN');
  });

  it('the coordinator is allowed, in either view', () => {
    expect(can('similarRequests', ba, ctx()).allowed).toBe(true);
    expect(can('similarForDomain', ba, ctx({ domain: 'legal' })).allowed).toBe(true);
    expect(can('dismissSimilar', ba, ctx()).allowed).toBe(true);
  });

  it('only an admin may rebuild the index', () => {
    expect(can('rebuildIndex', admin, {}).allowed).toBe(true);
    expect(code(can('rebuildIndex', ba, {}))).toBe('FORBIDDEN');
    expect(code(can('rebuildIndex', revSec, ctx()))).toBe('FORBIDDEN');
    expect(code(can('rebuildIndex', undefined, {}))).toBe('UNAUTHENTICATED');
  });

  it('an unreadable request answers as the read rule does (same code)', () => {
    for (const actor of [otherSubmitter, revLegal, undefined]) {
      const read = can('readSubmission', actor, ctx());
      expect(read.allowed).toBe(false);
      for (const a of ['similarRequests', 'similarForDomain', 'dismissSimilar'] as const) expect(code(can(a, actor, ctx())), a).toBe(code(read));
    }
  });
});

describe('similar past requests: which candidates a person may be shown', () => {
  const securityPast = sub({ stage: 'decided', domainReviews: [{ domain: 'security', closedAt: '2026-01-05T00:00:00.000Z' }], routing: { results: [{ domain: 'security', final: true }] } });
  const legalPast = sub({ stage: 'decided', domainReviews: [{ domain: 'legal' }] });
  const noReviews = sub({ stage: 'withdrawn', domainReviews: [] });

  it('the Security reviewer sees only candidates Security reviewed', () => {
    const shown = [securityPast, legalPast, noReviews].filter((c) => canShowSimilarCandidate(revSec, c, { domain: 'security' }));
    expect(shown).toEqual([securityPast]);
  });

  it('a candidate whose Security review was removed is not shown in the Security view', () => {
    const removed = sub({ domainReviews: [{ domain: 'security', closedAt: '2026-01-02T00:00:00.000Z' }], routing: { results: [{ domain: 'security', final: false }] } });
    expect(canShowSimilarCandidate(revSec, removed, { domain: 'security' })).toBe(false);
  });

  it('the read rule is re-checked: a reviewer of another domain is not shown a Security candidate', () => {
    expect(canShowSimilarCandidate(revLegal, securityPast, { domain: 'security' })).toBe(false);
    expect(canShowSimilarCandidate(revLegal, securityPast)).toBe(false);
  });

  it('a requester is shown nothing, not even their own past request', () => {
    expect(canShowSimilarCandidate(owner, securityPast)).toBe(true); // the read rule alone allows the owner; the endpoint is closed to them by can()
    expect(can('similarRequests', owner, ctx()).allowed).toBe(false);
    expect(canShowSimilarCandidate(otherSubmitter, securityPast)).toBe(false);
    expect(canShowSimilarCandidate(undefined, securityPast)).toBe(false);
  });

  it('the coordinator sees any candidate; with a domain, only that domain\'s reviewed ones', () => {
    expect(canShowSimilarCandidate(ba, legalPast)).toBe(true);
    expect(canShowSimilarCandidate(ba, noReviews)).toBe(true);
    expect(canShowSimilarCandidate(ba, legalPast, { domain: 'security' })).toBe(false);
    expect(canShowSimilarCandidate(admin, securityPast, { domain: 'security' })).toBe(true);
  });
});
