// The part of asking for a job that every task shares: the one-job-at-a-time lock, the queued job and the queue message.
import type { RequestAiJobResponse } from '@intake/shared/api/ai';
import type { AiTaskKind, DomainId } from '@intake/shared/definitions/types';
import type { AiJob, ContextMode, ContextReason, PastContext } from '@intake/shared/ports/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError } from '../../http/domainError.ts';
import { LOCK_TTL_SECONDS, type AiDeps } from './deps.ts';
import { epochSeconds } from './shared.ts';

/** What a door draft adds to its job: the context chosen (ADR-A4). `pastContext` is text, kept like `inputText`; `contextRefs` are ids only. */
export interface JobContext {
  mode: ContextMode;
  reason: ContextReason;
  refs?: string[];
  past?: PastContext[];
}

/** `inputText` is kept on the job only until it ends (the worker removes it). The model is not called here. */
export async function startAiJob(deps: AiDeps, actor: AuthContext, submissionId: string, task: AiTaskKind, domain: DomainId | undefined, inputText: string, context?: JobContext): Promise<RequestAiJobResponse> {
  const now = deps.clock.now();
  const jobId = deps.ids.ulid();
  const held = await deps.aiJobs.acquireLock(submissionId, task, domain, LOCK_TTL_SECONDS, epochSeconds(now), jobId);
  if (!held) {
    throw new DomainError('JOB_ALREADY_RUNNING', 'AI suggestions are already being prepared for this request. Wait for them to finish.', {
      blockedBy: ['AI suggestions are already being prepared for this request.'],
      entity: 'aiJob',
    });
  }

  const job: AiJob = {
    id: jobId,
    submissionId,
    task,
    ...(domain !== undefined ? { domain } : {}),
    status: 'queued',
    requestedBy: actor.oid,
    createdAt: now,
    inputText,
    ...(context
      ? {
          contextMode: context.mode,
          contextReason: context.reason,
          ...(context.refs && context.refs.length > 0 ? { contextRefs: context.refs } : {}),
          ...(context.past && context.past.length > 0 ? { pastContext: context.past } : {}),
        }
      : {}),
  };
  try {
    await deps.aiJobs.createJob(job);
    await deps.jobQueue.enqueue({ submissionId, jobId: job.id });
  } catch (error) {
    await deps.aiJobs.releaseLock(submissionId, task, domain, jobId);
    throw error;
  }
  return { jobId: job.id, status: 'queued' };
}
