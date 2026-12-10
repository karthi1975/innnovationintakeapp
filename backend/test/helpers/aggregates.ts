// Builders for submissions and history events used by the repository contract and the seed tests.
import type { HistoryEvent, SubmissionAggregate } from '@intake/shared/ports/models';

let counter = 0;
const uniq = (): string => `${Date.now().toString(36)}${(counter += 1).toString(36)}${Math.random().toString(36).slice(2, 8)}`.toUpperCase().padEnd(26, '0').slice(0, 26);

export const newId = uniq;

export function makeAggregate(over: Partial<SubmissionAggregate> = {}): SubmissionAggregate {
  const id = over.id ?? uniq();
  return {
    id,
    typeId: 'innovation',
    definitionVersion: 1,
    stage: 'draft',
    stageEnteredAt: '2026-01-05T09:00:00.000Z',
    submitter: { oid: `oid-${id}`, name: 'Sam Ortiz', email: 'sam@example.test', department: 'Nursing' },
    title: 'A synthetic idea',
    answers: { 'basics.title': 'A synthetic idea' },
    extra: {},
    domainReviews: [],
    version: 1,
    createdAt: '2026-01-05T09:00:00.000Z',
    updatedAt: '2026-01-05T09:00:00.000Z',
    ...over,
  };
}

export function makeEvent(agg: Pick<SubmissionAggregate, 'id' | 'typeId'>, over: Partial<HistoryEvent> = {}): HistoryEvent {
  return {
    id: uniq(),
    submissionId: agg.id,
    typeId: agg.typeId,
    at: '2026-01-05T09:00:00.000Z',
    actor: { oid: 'oid-actor', name: 'Actor' },
    action: 'created',
    visibility: 'all',
    ...over,
  };
}
