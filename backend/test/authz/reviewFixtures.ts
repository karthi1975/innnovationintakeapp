// Records and request pieces the route sweep needs for the domain review routes (T21). Each route gets its own
// request in domain review with a Security review, so one persona's write never spends another route's state.
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import { makeAggregate } from '../helpers/aggregates.ts';
import type { TestRuntime } from '../helpers/deps.ts';
import { SWEEP_PEOPLE, type Fixtures } from './routeSweep.ts';

type Kind = 'get' | 'assign' | 'signOff' | 'withdraw' | 'flag';
export type ReviewSweepWorld = Record<Kind, string>;

export async function reviewSweepSetup(rt: TestRuntime): Promise<ReviewSweepWorld> {
  const owner = { oid: SWEEP_PEOPLE.submitterOwn.oid, name: 'submitterOwn', email: 'o@example.test' };
  const base = (over: Partial<SubmissionAggregate> = {}): SubmissionAggregate =>
    makeAggregate({
      stage: 'domainReview',
      previousStage: 'assessment',
      submitter: owner,
      extra: { routing: { computedAt: '2026-01-05T09:00:00.000Z', results: [{ domain: 'security', domainLabel: 'Security', final: true, finalReason: 'New data access.' }] } },
      domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' }],
      ...over,
    });
  const signed = base({
    domainReviews: [
      { domain: 'security', status: 'signedOff', openedAt: '2026-01-05T09:00:00.000Z', signedOffBy: 'reviewerOwnDomain', signedOffAt: '2026-01-06T09:00:00.000Z', signedOffByOid: SWEEP_PEOPLE.reviewerOwnDomain.oid } as never,
    ],
  });
  const records: Record<Kind, SubmissionAggregate> = { get: base(), assign: base(), signOff: base(), withdraw: signed, flag: base() };
  for (const r of Object.values(records)) await rt.deps.submissionWriter.create(r, []);
  return Object.fromEntries(Object.entries(records).map(([k, v]) => [k, v.id])) as ReviewSweepWorld;
}

const json = (o: unknown): string => JSON.stringify(o);

export const reviewFixtures: Fixtures<ReviewSweepWorld> = {
  'review.queue': () => ({ pathParameters: { typeId: 'innovation', domain: 'security' } }),
  'review.get': (_p, w) => ({ pathParameters: { id: w.get, domain: 'security' } }),
  'review.assign': (_p, w) => ({ pathParameters: { id: w.assign, domain: 'security' }, body: json({ oid: SWEEP_PEOPLE.reviewerOwnDomain.oid, expectedVersion: 0 }) }),
  'review.signOff': (_p, w) => ({ pathParameters: { id: w.signOff, domain: 'security' }, body: json({ comment: 'Fine.', expectedVersion: 0 }) }),
  'review.withdraw': (_p, w) => ({ pathParameters: { id: w.withdraw, domain: 'security' }, body: json({ reason: 'I need to look again.', expectedVersion: 0 }) }),
  'review.flag': (_p, w) => ({ pathParameters: { id: w.flag, domain: 'security' }, body: json({ reason: 'This does not belong with Security.' }) }),
};
