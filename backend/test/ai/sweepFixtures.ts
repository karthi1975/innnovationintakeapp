// Records and request pieces the route sweep needs for the AI routes. Merged into the submitter fixtures.
import type { Persona } from '@intake/shared/policy/matrix';
import type { AiJob, AiSuggestion } from '@intake/shared/ports/index';
import { suggestionId } from '../../src/ai/suggestionIds.ts';
import type { TestRuntime } from '../helpers/deps.ts';
import type { Fixtures } from '../authz/routeSweep.ts';

export interface AiSweepWorld {
  jobId: string;
  /** One suggestion per persona who may be allowed to decide it, so the sweep's decisions never collide. */
  suggestionFor: Partial<Record<Persona, string>>;
}

const JOB = 'SWEEPJOB0000000000000000A';

export async function aiSweepSetup(rt: TestRuntime, recordId: string): Promise<AiSweepWorld> {
  const base: AiJob = { id: JOB, submissionId: recordId, task: 'prefill', status: 'succeeded', requestedBy: 'x', createdAt: '2026-01-05T09:00:00.000Z', finishedAt: '2026-01-05T09:00:05.000Z' };
  await rt.deps.aiJobs.createJob(base);
  const staffJob: AiJob = { ...base, id: 'SWEEPJOB0000000000000000B', task: 'routingFacts' };
  const scoreJob: AiJob = { ...base, id: 'SWEEPJOB0000000000000000C', task: 'domainScore', domain: 'security' };
  await rt.deps.aiJobs.createJob(staffJob);
  await rt.deps.aiJobs.createJob(scoreJob);
  const sug = (job: AiJob, task: AiSuggestion['task'], payload: unknown): AiSuggestion => ({ id: suggestionId(job.id, 1), submissionId: recordId, jobId: job.id, task, payload, verified: true });
  const prefill = sug(base, 'prefill', { questionId: 'basics.title', value: 'T', quote: 'quote text' });
  const facts = sug(staffJob, 'routingFacts', { note: 'not presented in this build' });
  // A score is decided on its own route; the generic route answers 409 to whoever the policy lets in (a reviewer of the domain).
  const score = sug(scoreJob, 'domainScore', { domain: 'security', rubricId: 'sample-overall', sample: true, score: 3, rationale: 'x', criteria: [], unratedCriterionIds: [] });
  await rt.deps.aiSuggestions.putMany([prefill, facts, score]);
  return {
    jobId: JOB,
    suggestionFor: { submitterOwn: prefill.id, ba: facts.id, admin: facts.id, reviewerOwnDomain: score.id },
  };
}

export const aiFixtures = (id: (w: { record: string }) => string): Fixtures<{ record: string; ai: AiSweepWorld }> => ({
  'ai.requestJob': (_p, w) => ({ pathParameters: { id: id(w) }, body: JSON.stringify({ task: 'prefill', narrative: 'a synthetic idea' }) }),
  'ai.getJob': (_p, w) => ({ pathParameters: { id: id(w), jobId: w.ai.jobId } }),
  'ai.listSuggestions': (_p, w) => ({ pathParameters: { id: id(w) } }),
  'ai.decideSuggestion': (p, w) => ({
    pathParameters: { id: id(w), sid: w.ai.suggestionFor[p] ?? w.ai.suggestionFor.ba ?? '' },
    body: JSON.stringify({ decision: 'reject' }),
  }),
  // "Accept all": the same suggestion per persona as the single decision; the record is still at version 1 here.
  'ai.decideSuggestionsBatch': (p, w) => ({
    pathParameters: { id: id(w) },
    body: JSON.stringify({ expectedVersion: 1, decisions: [{ suggestionId: w.ai.suggestionFor[p] ?? w.ai.suggestionFor.ba ?? '', decision: 'reject' }] }),
  }),
});
