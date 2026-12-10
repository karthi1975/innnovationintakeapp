// POST /api/submissions/{id}/ai-jobs: policy, then the lock, then a queued job. The model is not called here.
import { MAX_NARRATIVE_LENGTH, type RequestAiJobRequest, type RequestAiJobResponse } from '@intake/shared/api/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import type { AiJob } from '@intake/shared/ports/ai';
import { DomainError, invalid } from '../../http/domainError.ts';
import { isImplemented } from '../../ai/registry.ts';
import { NARRATIVE_QUESTION_ID } from '../../ai/tasks/prefill.ts';
import { authorize, loadSubmission } from '../submissions/access.ts';
import { LOCK_TTL_SECONDS, type AiDeps } from './deps.ts';
import { actionFor, epochSeconds } from './shared.ts';

export async function requestAiJob(deps: AiDeps, actor: AuthContext, id: string, input: RequestAiJobRequest): Promise<RequestAiJobResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  const { task } = input;

  // 1. Who, and in which stage (the policy). A stranger learns nothing else.
  if (task === 'domainScore' && input.domain === undefined) throw invalid('Say which domain to score.', { domain: ['Choose a domain.'] });
  authorize(actionFor(task), actor, { def, submission: ws, ...(input.domain !== undefined ? { domain: input.domain } : {}) });

  // 2. Whether this build and this request type offer that help.
  const config = def.aiTasks.find((c) => c.kind === task);
  if (!isImplemented(task) || !config) {
    throw new DomainError('REQUIREMENT_UNMET', 'This kind of AI help is not available yet.', { blockedBy: ['This kind of AI help is not available yet.'] });
  }
  if (!config.stages.includes(ws.stage)) {
    throw new DomainError('WRONG_STAGE', 'AI help is not available at this stage of the request.', { blockedBy: ['AI help is not available at this stage of the request.'] });
  }

  // 3. The text to work on (prefill).
  const sent = input.narrative?.trim();
  const saved = ws.answers[NARRATIVE_QUESTION_ID];
  const narrative = sent !== undefined && sent !== '' ? sent : typeof saved === 'string' ? saved.trim() : '';
  if (narrative === '') throw invalid('Write your idea in your own words first.', { narrative: ['Write a few sentences about your idea, then ask for suggestions.'] });
  if (narrative.length > MAX_NARRATIVE_LENGTH) {
    throw invalid('Your text is too long for suggestions.', { narrative: [`Shorten it to ${MAX_NARRATIVE_LENGTH} characters or fewer.`] });
  }

  // 4. One job per (request, task) at a time.
  const now = deps.clock.now();
  const jobId = deps.ids.ulid();
  const held = await deps.aiJobs.acquireLock(ws.id, task, input.domain, LOCK_TTL_SECONDS, epochSeconds(now), jobId);
  if (!held) {
    throw new DomainError('JOB_ALREADY_RUNNING', 'AI suggestions are already being prepared for this request. Wait for them to finish.', {
      blockedBy: ['AI suggestions are already being prepared for this request.'],
      entity: 'aiJob',
    });
  }

  const job: AiJob = {
    id: jobId,
    submissionId: ws.id,
    task,
    ...(input.domain !== undefined ? { domain: input.domain } : {}),
    status: 'queued',
    requestedBy: actor.oid,
    createdAt: now,
    inputText: narrative,
  };
  try {
    await deps.aiJobs.createJob(job);
    await deps.jobQueue.enqueue({ submissionId: ws.id, jobId: job.id });
  } catch (error) {
    await deps.aiJobs.releaseLock(ws.id, task, input.domain, jobId);
    throw error;
  }
  return { jobId: job.id, status: 'queued' };
}
