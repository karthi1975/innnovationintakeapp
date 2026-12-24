// M1: a reviewer whose domain was removed from the request (a resolved misroute flag) is refused by `can()` itself,
// for every action that depends on being a reviewer of it, so a direct caller cannot reopen the request.
import { describe, expect, it } from 'vitest';
import { def, owner, revSec } from '../engine/workflow/fixture.ts';
import { can, isRemovedReview, type PolicyAction, type PolicyContext, type PolicySubmission } from './index.ts';

const stage = def.workflow.stages.find((s) => s.signOffOpen)!;
const base = (over: Partial<PolicySubmission>): PolicySubmission => ({ stage: stage.id, stageEnteredAt: '2026-01-05T09:00:00.000Z', submitter: { oid: owner.oid }, domainReviews: [], ...over });
const routed = { results: [{ domain: 'security', final: true }] };
const removed = base({ domainReviews: [{ domain: 'security', closedAt: '2026-01-06T09:00:00.000Z' }], routing: { results: [{ domain: 'security', final: false }] } });
const open = base({ domainReviews: [{ domain: 'security' }], routing: routed });
const decided = base({ domainReviews: [{ domain: 'security', closedAt: '2026-01-07T09:00:00.000Z' }], routing: routed });

const ACTIONS: [PolicyAction, PolicyContext][] = [
  ['readSubmission', {}],
  ['downloadAttachment', {}],
  ['exportRequest', {}],
  ['signOff', { domain: 'security', def }],
  ['assignOwnDomainReview', { domain: 'security' }],
  ['flagMisrouted', { domain: 'security' }],
  ['attachFile', { def }],
];

const orphan = base({ domainReviews: [{ domain: 'security' }], routing: { results: [{ domain: 'security', final: false }] } });
const beforeRouting = base({ domainReviews: [{ domain: 'security' }] });

describe('a reviewer of a removed domain (M1)', () => {
  it('R3: an open review whose domain is not routed is removed, so it gives no access; with no stored routing yet it is not', () => {
    expect(isRemovedReview(orphan, orphan.domainReviews[0]!)).toBe(true);
    expect(can('readSubmission', revSec, { submission: orphan })).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(can('signOff', revSec, { domain: 'security', def, submission: orphan }).allowed).toBe(false);
    expect(isRemovedReview(beforeRouting, beforeRouting.domainReviews[0]!)).toBe(false);
    expect(can('readSubmission', revSec, { submission: beforeRouting }).allowed).toBe(true);
  });

  it('isRemovedReview: closed and no longer routed; a review closed by the decision is not removed; an open one is not', () => {
    expect(isRemovedReview(removed, removed.domainReviews[0]!)).toBe(true);
    expect(isRemovedReview(decided, decided.domainReviews[0]!)).toBe(false);
    expect(isRemovedReview(open, open.domainReviews[0]!)).toBe(false);
  });

  it.each(ACTIONS)('can(%s) is refused (403) once the reviewer\'s domain was removed, and allowed while it is part of the request', (action, ctx) => {
    const refused = can(action, revSec, { ...ctx, submission: removed });
    expect(refused).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(can(action, revSec, { ...ctx, submission: open }).allowed).toBe(true);
  });

  it('a reviewer of a domain closed by the decision (not removed) still reads the request', () => {
    expect(can('readSubmission', revSec, { submission: decided }).allowed).toBe(true);
  });
});
