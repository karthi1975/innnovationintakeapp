// GET /api/submissions/{id}/ai-jobs/{jobId} and GET /api/submissions/{id}/ai-suggestions.
import type { AiJobResponse, AiSuggestionsResponse } from '@intake/shared/api/ai';
import { isAiTaskJob } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { notFound } from '../../http/domainError.ts';
import { authorizeRead, loadSubmission } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import { retractOfFailedJobs, settleLostJob, settleLostJobsOf } from './lostJob.ts';
import { isChecksTask, storedAiChecks } from '../../ai/tasks/aiChecks.ts';
import { loadCandidate } from '../retrieval/similarRequests.ts';
import { isBriefItem, isComparisonPayload, mayAudienceSee, toJobResponse, toSuggestionResponse } from './shared.ts';

export async function getAiJob(deps: AiDeps, actor: AuthContext, id: string, jobId: string): Promise<AiJobResponse> {
  const loaded = await loadSubmission(deps, id);
  const audience = authorizeRead(actor, loaded);
  const stored = await deps.aiJobs.getJob(loaded.ws.id, jobId);
  const job = stored ? await settleLostJob(deps, stored) : stored;
  // An owner sees a door draft only when they asked for it.
  // A system job (the index job) is not part of the AI job API.
  if (!job || !isAiTaskJob(job) || !(mayAudienceSee(audience, job.task) || (job.task === 'doorDraft' && job.requestedBy === actor.oid))) throw notFound('That AI job was not found.');
  const count = job.status === 'succeeded' ? (await deps.aiSuggestions.list(loaded.ws.id)).filter((s) => s.jobId === job.id).length : undefined;
  return toJobResponse(job, count);
}

export async function listAiSuggestions(deps: AiDeps, actor: AuthContext, id: string): Promise<AiSuggestionsResponse> {
  const loaded = await loadSubmission(deps, id);
  const audience = authorizeRead(actor, loaded);
  const jobs = await settleLostJobsOf(deps, loaded.ws.id);
  const unretracted = (await deps.aiSuggestions.list(loaded.ws.id)).filter((s) => s.supersededByJobId === undefined);
  // A failed job never shows live suggestions: any it still has are taken back now (and left out of this answer whether or not that worked).
  const stale = await retractOfFailedJobs(deps, jobs, unretracted);
  const live = unretracted.filter((s) => !stale.has(s.jobId));
  // An owner sees a door draft only when they asked for it.
  const mine = new Set<string>();
  if (audience === 'submitter') {
    for (const jobId of new Set(live.filter((s) => s.task === 'doorDraft').map((s) => s.jobId))) {
      if ((await deps.aiJobs.getJob(loaded.ws.id, jobId))?.requestedBy === actor.oid) mine.add(jobId);
    }
  }
  const mayReadBrief = (domain: string | undefined): boolean => audience === 'staff' && domain !== undefined && (actor.roles.includes('ba') || actor.roles.includes('admin') || actor.roles.includes(`domain:${domain}`));
  const domainOf = (requirementId: unknown): string | undefined => loaded.def.doorRequirements?.find((r) => r.id === requirementId)?.domain;
  const items: AiSuggestionsResponse['items'] = [];
  for (const s of live.filter((x) => mayAudienceSee(audience, x.task) || mine.has(x.jobId))) {
    if (isBriefItem(s)) {
      // The brief and the comparisons are for staff of that domain (and the coordinator and admin): never the requester.
      if (!mayReadBrief(domainOf((s.payload as { requirementId?: unknown }).requirementId))) continue;
      // A comparison names a past request: shown only when this reader may open that request right now (the same live check as `draftContext.refs`).
      if (isComparisonPayload(s.payload) && !(await loadCandidate(deps, actor, s.payload.requestId, { kind: 'staff' }))) continue;
    }
    const r = toSuggestionResponse(s);
    if (r) items.push(r);
  }
  // AI checks (C2): only the requester reads them, and only for a request type that asks for them. Their items are never suggestions.
  const asksChecks = audience === 'submitter' && isChecksTask(loaded.def.aiTasks.find((c) => c.kind === 'prefill'));
  const checks = asksChecks ? { enabled: true as const, items: storedAiChecks(live).map((c) => ({ questionId: c.questionId, answer: c.answer, suggested: c.suggested, quote: c.quote, sourceQuestionId: c.sourceQuestionId, descriptionHash: c.descriptionHash, raisedBy: 'ai' as const })) } : undefined;
  return { items, ...(checks ? { checks } : {}) };
}

