// GET /api/submissions/{id}/ai-jobs/{jobId} and GET /api/submissions/{id}/ai-suggestions.
import type { AiJobResponse, AiSuggestionsResponse } from '@intake/shared/api/ai';
import { isAiTaskJob } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { notFound } from '../../http/domainError.ts';
import { authorizeRead, loadSubmission } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import { mayAudienceSee, toJobResponse, toSuggestionResponse } from './shared.ts';

export async function getAiJob(deps: AiDeps, actor: AuthContext, id: string, jobId: string): Promise<AiJobResponse> {
  const loaded = await loadSubmission(deps, id);
  const audience = authorizeRead(actor, loaded);
  const job = await deps.aiJobs.getJob(loaded.ws.id, jobId);
  // An owner sees a door draft only when they asked for it.
  // A system job (the index job) is not part of the AI job API.
  if (!job || !isAiTaskJob(job) || !(mayAudienceSee(audience, job.task) || (job.task === 'doorDraft' && job.requestedBy === actor.oid))) throw notFound('That AI job was not found.');
  const count = job.status === 'succeeded' ? (await deps.aiSuggestions.list(loaded.ws.id)).filter((s) => s.jobId === job.id).length : undefined;
  return toJobResponse(job, count);
}

export async function listAiSuggestions(deps: AiDeps, actor: AuthContext, id: string): Promise<AiSuggestionsResponse> {
  const loaded = await loadSubmission(deps, id);
  const audience = authorizeRead(actor, loaded);
  const live = (await deps.aiSuggestions.list(loaded.ws.id)).filter((s) => s.supersededByJobId === undefined);
  // An owner sees a door draft only when they asked for it.
  const mine = new Set<string>();
  if (audience === 'submitter') {
    for (const jobId of new Set(live.filter((s) => s.task === 'doorDraft').map((s) => s.jobId))) {
      if ((await deps.aiJobs.getJob(loaded.ws.id, jobId))?.requestedBy === actor.oid) mine.add(jobId);
    }
  }
  const items = live
    .filter((s) => mayAudienceSee(audience, s.task) || mine.has(s.jobId))
    .flatMap((s) => {
      const r = toSuggestionResponse(s);
      return r ? [r] : [];
    });
  return { items };
}
