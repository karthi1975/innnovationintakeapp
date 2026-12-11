// Records and request pieces the route sweep needs for the door routes (D07). One request of the door test type, in
// domain review, routed to Security and Legal with both reviews open, owned by `submitterOwn`. The requirements used
// have every acting role responsible, so each persona's outcome is decided by the shared policy alone.
import { suggestionId as makeSuggestionId } from '../../src/ai/suggestionIds.ts';
import { makeDoorRequest, publishDoorType } from '../contracts/doors.world.ts';
import type { TestRuntime } from '../helpers/deps.ts';
import { SWEEP_PEOPLE, type Fixtures } from './routeSweep.ts';

export interface DoorSweepWorld {
  id: string;
  /** A door draft already made for the owner (D12): the decision route needs a suggestion to find. */
  suggestionId: string;
}

export async function doorsSweepSetup(rt: TestRuntime): Promise<DoorSweepWorld> {
  await publishDoorType(rt);
  const agg = await makeDoorRequest(rt, SWEEP_PEOPLE.submitterOwn.oid);
  // A finished doorDraft job asked for by the owner, with one pending suggestion for the all-responsible requirement.
  const jobId = 'SWEEPJOB0000000000000000001';
  const suggestionId = makeSuggestionId(jobId, 1);
  await rt.deps.aiJobs.createJob({ id: jobId, submissionId: agg.id, task: 'doorDraft', domain: 'security', status: 'succeeded', requestedBy: SWEEP_PEOPLE.submitterOwn.oid, createdAt: '2026-01-05T09:00:00.000Z' });
  await rt.deps.aiSuggestions.putMany([
    { id: suggestionId, submissionId: agg.id, jobId, task: 'doorDraft', payload: { questionId: 'door.all', value: 'A made-up draft.', quote: 'made up', requirementId: 'security.all' }, verified: true },
  ]);
  return { id: agg.id, suggestionId };
}

const json = (o: unknown): string => JSON.stringify(o);

export const doorsFixtures: Fixtures<DoorSweepWorld> = {
  'doors.get': (_p, w) => ({ pathParameters: { id: w.id } }),
  'doors.saveAnswers': (_p, w) => ({ pathParameters: { id: w.id }, body: json({ requirementId: 'security.all', answers: { 'door.all': 'Sweep answer.' }, baseRevs: {} }) }),
  'doors.externalForm': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.irqAll' }, body: json({ statusId: 'completed', expectedVersion: 0 }) }),
  'doors.waive': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.all' }, body: json({ reason: 'Sweep reason.', expectedVersion: 0 }) }),
  'doors.unwaive': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.all' }, body: json({ reason: 'Sweep reason.', expectedVersion: 0 }) }),
  'doors.recordedElsewhere': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.docAll' }, body: json({ location: 'A made-up shelf', reason: 'Sweep reason.', expectedVersion: 0 }) }),
  'doors.issue': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.docAll2' }, body: json({ expectedSeq: 0 }) }),
  'doors.snapshots': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.docAll2' } }),
  'doors.aiDraft': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.all' } }),
  'doors.aiDecide': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.all', sid: w.suggestionId }, body: json({ decision: 'reject' }) }),
  'doors.snapshot': (_p, w) => ({ pathParameters: { id: w.id, rid: 'security.docAll2', n: '1' } }),
};
