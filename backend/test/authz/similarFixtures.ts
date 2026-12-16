// Records and request pieces the route sweep needs for the similar-requests routes (IR-A8). Retrieval is wired (so a mark can be stored),
// and a second request with a Security review gives the "Not similar" routes something every allowed persona may open.
import type { Persona } from '@intake/shared/policy/matrix';
import type { RequestIndexEntry } from '@intake/shared/ports/index';
import { TableRetrievalIndex } from '../../src/adapters/table/repositories/TableRetrievalIndex.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import type { TestRuntime } from '../helpers/deps.ts';
import { SWEEP_PEOPLE, type Fixtures } from './routeSweep.ts';

export interface SimilarSweepWorld {
  /** Another request in domain review with a Security review. */
  other: string;
}

export async function similarSweepSetup(rt: TestRuntime): Promise<SimilarSweepWorld> {
  rt.deps.retrieval = { index: new TableRetrievalIndex<RequestIndexEntry>(rt.table), embed: false };
  const other = makeAggregate({
    stage: 'domainReview',
    previousStage: 'triage',
    reference: 'INN-2026-0002',
    submitter: { oid: SWEEP_PEOPLE.submitterOther.oid, name: 'submitterOther', email: 'x@example.test' },
    domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: '2026-01-05T09:00:00.000Z' }],
  });
  await rt.deps.submissionWriter.create(other, []);
  return { other: other.id };
}

const domainOf = (p: Persona): string => (p === 'reviewerOtherDomain' ? 'legal' : 'security');

export const similarFixtures: Fixtures<SimilarSweepWorld & { record: string }> = {
  'similar.list': (_p, w) => ({ pathParameters: { id: w.record } }),
  'similar.listForDomain': (p, w) => ({ pathParameters: { id: w.record, domain: domainOf(p) } }),
  'similar.notSimilar': (p, w) => ({ pathParameters: { id: w.record, otherId: w.other }, body: JSON.stringify({ domain: domainOf(p) }) }),
  'similar.undoNotSimilar': (p, w) => ({ pathParameters: { id: w.record, otherId: w.other }, body: JSON.stringify({ domain: domainOf(p) }) }),
};
