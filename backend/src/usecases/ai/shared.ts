// Pieces the AI use-cases share: the policy action per task, the DTO mapping, id and time helpers.
import { aiErrorMessage, type AiJobResponse, type AiSuggestionResponse, type AiSuggestionStatus } from '@intake/shared/api/ai';
import type { AiTaskKind, AnswerValue } from '@intake/shared/definitions/types';
import type { PolicyAction } from '@intake/shared/policy/index';
import type { AiSuggestion, AiTaskJob } from '@intake/shared/ports/ai';
import type { Audience } from '../submissions/access.ts';
import type { DoorDraftPayload } from '../../ai/tasks/doorDraft.ts';
import type { DoorDraftV2Payload } from '@intake/shared/ports/doorBrief';
import type { PrefillPayload } from '../../ai/tasks/prefill.ts';

// `routingAdds` maps to an action no role holds: whatever else is missed, it is refused (ADR-RA9).
export const actionFor = (task: AiTaskKind): PolicyAction => (task === 'routingAdds' ? 'aiRoutingAdds' : task === 'prefill' ? 'aiPrefill' : task === 'domainScore' ? 'aiDomainScore' : 'aiStaffTask');

export const epochSeconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

/** A person who owns the request and is not staff sees only their own prefill. */
export const mayAudienceSee = (audience: Audience, task: AiTaskKind): boolean => audience === 'staff' || task === 'prefill';

export function toJobResponse(job: AiTaskJob, suggestionCount?: number): AiJobResponse {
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

export const isDoorDraftPayload = (p: unknown): p is DoorDraftPayload => isPrefillPayload(p) && typeof (p as DoorDraftPayload).requirementId === 'string';

const isMayMean = (m: unknown): m is NonNullable<PrefillPayload['mayMean']> => typeof m === 'object' && m !== null && 'value' in m && typeof (m as { quote?: unknown }).quote === 'string';

type BriefPayload = Extract<DoorDraftV2Payload, { kind: 'brief' }>;
type ComparisonPayload = Extract<DoorDraftV2Payload, { kind: 'comparison' }>;
const str = (v: unknown): v is string => typeof v === 'string';
const kindOf = (p: unknown, kind: string): boolean => typeof p === 'object' && p !== null && (p as { kind?: unknown }).kind === kind && str((p as { requirementId?: unknown }).requirementId);

/** A brief point of a version 2 door draft: a point about the request with its quote. It is never an answer. */
export const isBriefPayload = (p: unknown): p is BriefPayload => kindOf(p, 'brief') && str((p as BriefPayload).text) && str((p as BriefPayload).quote);

/** A comparison with a past request of a version 2 door draft. It is never an answer. */
export const isComparisonPayload = (p: unknown): p is ComparisonPayload =>
  kindOf(p, 'comparison') && str((p as ComparisonPayload).requestId) && str((p as ComparisonPayload).point) && str((p as ComparisonPayload).quoteThere);

/** A brief point or a comparison (staff only; Dismiss is the only decision on one). */
export const isBriefItem = (s: AiSuggestion): boolean => s.task === 'doorDraft' && (isBriefPayload(s.payload) || isComparisonPayload(s.payload));

/** Null for a task whose payload this build does not present. */
export function toSuggestionResponse(s: AiSuggestion): AiSuggestionResponse | null {
  const p = s.payload;
  if (s.task === 'doorDraft' && (isBriefPayload(p) || isComparisonPayload(p))) {
    const status = statusOf(s);
    const base = { id: s.id, jobId: s.jobId, task: s.task, questionId: '', requirementId: p.requirementId, proposedValue: '', status, ...(s.decision !== undefined ? { decidedAt: s.decision.at } : {}) };
    return 'text' in p
      ? { ...base, quote: p.quote, kind: 'brief', text: p.text, ...(p.quoteLabel !== undefined ? { quoteLabel: p.quoteLabel } : {}), ...(str(p.quoteQuestionId) ? { quoteQuestionId: p.quoteQuestionId } : {}) }
      : { ...base, quote: '', kind: 'comparison', point: p.point, requestId: p.requestId, quoteThere: p.quoteThere, ...(p.quoteHere !== undefined ? { quoteHere: p.quoteHere } : {}), ...(p.quoteHere !== undefined && str(p.quoteHereQuestionId) ? { quoteHereQuestionId: p.quoteHereQuestionId } : {}), ...(p.quoteHereLabel !== undefined ? { quoteHereLabel: p.quoteHereLabel } : {}), ...(p.quoteThereLabel !== undefined ? { quoteThereLabel: p.quoteThereLabel } : {}) };
  }
  if (!(s.task === 'doorDraft' ? isDoorDraftPayload(p) : s.task === 'prefill' && isPrefillPayload(p))) return null;
  const payload = p as PrefillPayload;
  const sourceId = (payload as { quoteQuestionId?: unknown }).quoteQuestionId;
  const status = statusOf(s);
  return {
    id: s.id,
    jobId: s.jobId,
    task: s.task,
    questionId: payload.questionId,
    ...(s.task === 'doorDraft' ? { requirementId: (p as DoorDraftPayload).requirementId } : {}),
    proposedValue: payload.value,
    quote: payload.quote,
    ...(s.task === 'doorDraft' && payload.quote !== '' && str(sourceId) ? { quoteQuestionId: sourceId } : {}),
    ...(payload.notStated === true ? { notStated: true } : {}),
    ...(isMayMean(payload.mayMean) ? { mayMean: { value: payload.mayMean.value, quote: payload.mayMean.quote } } : {}),
    status,
    ...(s.decision !== undefined ? { decidedAt: s.decision.at } : {}),
    ...(status === 'edited' && s.decision?.editedValue !== undefined ? { editedValue: s.decision.editedValue as AnswerValue } : {}),
  };
}
