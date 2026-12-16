// Records and request pieces the route sweep needs for the T23 routes (score, summary, follow-ups). Each persona who is allowed to
// write gets a record of their own, so one persona's decision never spends another's suggestion or bumps its version.
import type { AuthContext } from '@intake/shared/ports/models';
import type { Persona } from '@intake/shared/policy/matrix';
import type { AiJob, AiSuggestion, SubmissionAggregate } from '@intake/shared/ports/index';
import type { AiTaskJob } from '@intake/shared/ports/ai';
import { suggestionId } from '../../src/ai/suggestionIds.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import type { TestRuntime } from '../helpers/deps.ts';
import { SWEEP_PEOPLE, type Fixtures } from '../authz/routeSweep.ts';

type Writer = 'ba' | 'admin';
export interface StaffSweepWorld {
  /** A request in domain review with Security's draft score. */
  score: { id: string; suggestion: string };
  /** A request in governance with a draft summary, per staff persona. */
  summary: Record<Writer, { id: string; suggestion: string }>;
  /** A request in triage with proposed follow-ups, per staff persona. */
  proposal: Record<Writer, { id: string; suggestion: string }>;
  /** A request in triage with an approved follow-up, per staff persona. */
  approved: Record<Writer, { id: string; followUp: string; withdrawable: { id: string; followUp: string } }>;
}

const owner = { oid: SWEEP_PEOPLE.submitterOwn.oid, name: 'submitterOwn', email: 'o@example.test' };
const AT = '2026-01-05T09:00:00.000Z';
const person = (p: AuthContext): { oid: string; name: string } => ({ oid: p.oid, name: p.name });

async function put(rt: TestRuntime, agg: SubmissionAggregate, task: AiTaskJob['task'], payload?: unknown, domain?: string) {
  await rt.deps.submissionWriter.create(agg, []);
  if (payload === undefined) return '';
  const job: AiJob = { id: `SWEEPSTAFFJOB${agg.id.slice(-13)}`, submissionId: agg.id, task, ...(domain ? { domain } : {}), status: 'succeeded', requestedBy: 'x', createdAt: AT, finishedAt: AT, model: 'fake-model', promptVersion: `${task}@1` };
  await rt.deps.aiJobs.createJob(job);
  const s: AiSuggestion = { id: suggestionId(job.id, 1), submissionId: agg.id, jobId: job.id, task, payload, verified: true };
  await rt.deps.aiSuggestions.putMany([s]);
  return s.id;
}

const scorePayload = { domain: 'security', rubricId: 'sample-overall', sample: true, score: 3, rationale: 'Mixed.', criteria: [{ id: 'strategicFit', label: 'Strategic fit', score: 3, note: 'Some.', quote: 'a quote' }], unratedCriterionIds: [] };
const summaryPayload = { text: 'A synthetic summary.', quotes: [] };
const proposalPayload = { label: 'Which clinics would start first?', type: 'longText', rationale: 'Scope.', evidence: [{ quote: 'a quote' }] };

export async function staffSweepSetup(rt: TestRuntime): Promise<StaffSweepWorld> {
  const routing = { computedAt: AT, results: [{ domain: 'security', domainLabel: 'Security', final: true, finalReason: 'New data access.' }] };
  const review = makeAggregate({ stage: 'domainReview', previousStage: 'assessment', submitter: owner, extra: { routing }, domainReviews: [{ domain: 'security', status: 'awaiting', openedAt: AT }] });
  const score = { id: review.id, suggestion: await put(rt, review, 'domainScore', scorePayload, 'security') };

  const summary = {} as StaffSweepWorld['summary'];
  const proposal = {} as StaffSweepWorld['proposal'];
  const approved = {} as StaffSweepWorld['approved'];
  for (const who of ['ba', 'admin'] as const) {
    const gov = makeAggregate({ stage: 'governance', previousStage: 'domainReview', submitter: owner });
    summary[who] = { id: gov.id, suggestion: await put(rt, gov, 'committeeSummary', summaryPayload) };
    const triage = makeAggregate({ stage: 'triage', previousStage: 'draft', submitter: owner });
    proposal[who] = { id: triage.id, suggestion: await put(rt, triage, 'followUps', proposalPayload) };
    const fu = {
      id: 'fu.SWEEPFOLLOWUP0000000000001',
      label: 'Which clinics would start first?',
      type: 'longText',
      status: 'approved',
      approvedBy: person(SWEEP_PEOPLE[who]),
      approvedAt: AT,
      origin: { suggestionId: 'x-001', jobId: 'x', model: 'fake-model', promptVersion: 'followUps@1', editedByBa: false },
    };
    const withFollowUp = makeAggregate({ stage: 'triage', previousStage: 'draft', submitter: owner, extra: { followUps: [fu] } });
    await put(rt, withFollowUp, 'followUps');
    // A request of its own for the withdraw route, so the edit route's write never changes the version this one expects.
    const fu2 = { ...fu, id: 'fu.SWEEPFOLLOWUP0000000000002', label: 'Who will keep the messages afterwards?' };
    const forWithdraw = makeAggregate({ stage: 'triage', previousStage: 'draft', submitter: owner, extra: { followUps: [fu2] } });
    await put(rt, forWithdraw, 'followUps');
    approved[who] = { id: withFollowUp.id, followUp: fu.id, withdrawable: { id: forWithdraw.id, followUp: fu2.id } };
  }
  return { score, summary, proposal, approved };
}

const json = (o: unknown): string => JSON.stringify(o);
const writer = (p: Persona): Writer => (p === 'admin' ? 'admin' : 'ba');

export const staffFixtures: Fixtures<StaffSweepWorld & { record: string }> = {
  'scores.get': (_p, w) => ({ pathParameters: { id: w.score.id, domain: 'security' } }),
  'scores.decide': (_p, w) => ({ pathParameters: { id: w.score.id, domain: 'security' }, body: json({ suggestionId: w.score.suggestion, decision: 'accept', expectedVersion: 0 }) }),
  'summary.get': (p, w) => ({ pathParameters: { id: w.summary[writer(p)].id } }),
  'summary.decide': (p, w) => ({ pathParameters: { id: w.summary[writer(p)].id }, body: json({ suggestionId: w.summary[writer(p)].suggestion, decision: 'accept', expectedVersion: 1 }) }),
  'followUps.list': (p, w) => ({ pathParameters: { id: w.proposal[writer(p)].id } }),
  'followUps.decide': (p, w) => ({ pathParameters: { id: w.proposal[writer(p)].id, sid: w.proposal[writer(p)].suggestion }, body: json({ decision: 'accept', expectedVersion: 1 }) }),
  'followUps.edit': (p, w) => ({ pathParameters: { id: w.approved[writer(p)].id, fid: w.approved[writer(p)].followUp }, body: json({ label: 'Which clinics start first?', type: 'longText', expectedVersion: 1 }) }),
  'followUps.withdraw': (p, w) => ({ pathParameters: { id: w.approved[writer(p)].withdrawable.id, fid: w.approved[writer(p)].withdrawable.followUp }, body: json({ expectedVersion: 1 }) }),
};

/**
 * The exact status of every conditional cell of the T23 routes. Only the reviewer of the domain confirms a score (a BA and an admin
 * are refused with 403, AI-3); only a BA or an admin decides a summary or a proposal (a submitter and a reviewer are refused with 403).
 */
export const staffExpected: Record<string, Partial<Record<Persona, number>>> = {
  'scores.decide': { submitterOwn: 403, ba: 403, reviewerOwnDomain: 200, admin: 403 },
  'summary.decide': { submitterOwn: 403, ba: 200, reviewerOwnDomain: 403, admin: 200 },
  'followUps.decide': { submitterOwn: 403, ba: 200, reviewerOwnDomain: 403, admin: 200 },
};
