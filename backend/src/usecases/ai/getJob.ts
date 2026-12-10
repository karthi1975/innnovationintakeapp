// GET /api/submissions/{id}/ai-jobs/{jobId} and GET /api/submissions/{id}/ai-suggestions.
import type { AiJobResponse, AiSuggestionsResponse } from '@intake/shared/api/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { notFound } from '../../http/domainError.ts';
import { authorizeRead, loadSubmission } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import { mayAudienceSee, toJobResponse, toSuggestionResponse } from './shared.ts';

export async function getAiJob(deps: AiDeps, actor: AuthContext, id: string, jobId: string): Promise<AiJobResponse> {
  const loaded = await loadSubmission(deps, id);
  const audience = authorizeRead(actor, loaded);
  const job = await deps.aiJobs.getJob(loaded.ws.id, jobId);
  if (!job || !mayAudienceSee(audience, job.task)) throw notFound('That AI job was not found.');
  const count = job.status === 'succeeded' ? (await deps.aiSuggestions.list(loaded.ws.id)).filter((s) => s.jobId === job.id).length : undefined;
  return toJobResponse(job, count);
}

export async function listAiSuggestions(deps: AiDeps, actor: AuthContext, id: string): Promise<AiSuggestionsResponse> {
  const loaded = await loadSubmission(deps, id);
  const audience = authorizeRead(actor, loaded);
  const items = (await deps.aiSuggestions.list(loaded.ws.id))
    .filter((s) => s.supersededByJobId === undefined && mayAudienceSee(audience, s.task))
    .flatMap((s) => {
      const r = toSuggestionResponse(s);
      return r ? [r] : [];
    });
  return { items };
}
