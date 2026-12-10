// Pieces the AI use-cases share: the policy action per task, the DTO mapping, id and time helpers.
import { aiErrorMessage, type AiJobResponse, type AiSuggestionResponse, type AiSuggestionStatus } from '@intake/shared/api/ai';
import type { AiTaskKind, AnswerValue } from '@intake/shared/definitions/types';
import type { PolicyAction } from '@intake/shared/policy/index';
import type { AiJob, AiSuggestion } from '@intake/shared/ports/ai';
import type { Audience } from '../submissions/access.ts';
import type { PrefillPayload } from '../../ai/tasks/prefill.ts';

export const actionFor = (task: AiTaskKind): PolicyAction => (task === 'prefill' ? 'aiPrefill' : task === 'domainScore' ? 'aiDomainScore' : 'aiStaffTask');

export const epochSeconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

/** A person who owns the request and is not staff sees only their own prefill. */
export const mayAudienceSee = (audience: Audience, task: AiTaskKind): boolean => audience === 'staff' || task === 'prefill';

export function toJobResponse(job: AiJob, suggestionCount?: number): AiJobResponse {
  return {
    id: job.id,
    task: job.task,
    status: job.status,
    createdAt: job.createdAt,
    ...(job.finishedAt !== undefined ? { finishedAt: job.finishedAt } : {}),
    ...(job.status === 'failed' && job.errorCode !== undefined ? { errorCode: job.errorCode, cause: aiErrorMessage(job.errorCode) } : {}),
    ...(job.status === 'succeeded' && suggestionCount !== undefined ? { suggestionCount } : {}),
    ...(job.status === 'succeeded' && job.dropped !== undefined ? { dropped: job.dropped } : {}),
  };
}

export const statusOf = (s: AiSuggestion): AiSuggestionStatus => (s.decision === undefined ? 'pending' : (s.decision.outcome ?? (s.decision.accepted ? 'accepted' : 'rejected')));

export const isPrefillPayload = (p: unknown): p is PrefillPayload =>
  typeof p === 'object' && p !== null && typeof (p as PrefillPayload).questionId === 'string' && typeof (p as PrefillPayload).quote === 'string' && 'value' in p;

/** Null for a task whose payload this build does not present. */
export function toSuggestionResponse(s: AiSuggestion): AiSuggestionResponse | null {
  if (s.task !== 'prefill' || !isPrefillPayload(s.payload)) return null;
  const status = statusOf(s);
  return {
    id: s.id,
    jobId: s.jobId,
    task: s.task,
    questionId: s.payload.questionId,
    proposedValue: s.payload.value,
    quote: s.payload.quote,
    status,
    ...(s.decision !== undefined ? { decidedAt: s.decision.at } : {}),
    ...(status === 'edited' && s.decision?.editedValue !== undefined ? { editedValue: s.decision.editedValue as AnswerValue } : {}),
  };
}
