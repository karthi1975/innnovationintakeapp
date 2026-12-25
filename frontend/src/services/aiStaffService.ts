/**
 * The staff AI tasks (T23): a draft score for one IT domain, the committee summary and follow-up questions. Each is
 * asked for with the generic job route, read on its own route and decided by a named person (AI-3). Nothing here
 * decides for anyone: a draft is a suggestion until a person accepts, edits or rejects it.
 */
import { isAnswerLost, LOST_TEXT } from '../components/reviewer/answerLost.ts';
import { AI_ERROR_MESSAGES } from '@intake/shared/api/ai';
import type { CommitteeSummaryResponse, DecideScoreRequest, DecideSummaryRequest, DomainScoreResponse, RequestAiJobRequest, RequestAiJobResponse } from '@intake/shared/api/ai';
import type { DecideFollowUpRequest, EditFollowUpRequest, FollowUpsResponse, WithdrawFollowUpRequest } from '@intake/shared/api/followUps';
import { endpoints } from '../config/api.ts';
import { get, patch, post } from './api.ts';
import { toApiFailure } from './submissionService.ts';

export type DraftTask = { task: 'domainScore'; domain: string } | { task: 'committeeSummary' } | { task: 'followUps' };

export const aiStaffService = {
  async requestDraft(submissionId: string, request: DraftTask): Promise<{ jobId: string }> {
    const body: RequestAiJobRequest = request;
    const res = await post<RequestAiJobResponse>(endpoints.aiJobs(submissionId), body, { harmless: true });
    return { jobId: res.jobId };
  },
  getScore: (id: string, domain: string) => get<DomainScoreResponse>(endpoints.domainScore(id, domain)),
  decideScore: (id: string, domain: string, body: DecideScoreRequest) => post<DomainScoreResponse>(endpoints.domainScoreDecision(id, domain), body),
  getSummary: (id: string) => get<CommitteeSummaryResponse>(endpoints.committeeSummary(id)),
  decideSummary: (id: string, body: DecideSummaryRequest) => post<CommitteeSummaryResponse>(endpoints.committeeSummaryDecision(id), body),
  listFollowUps: (id: string) => get<FollowUpsResponse>(endpoints.followUps(id)),
  decideFollowUp: (id: string, sid: string, body: DecideFollowUpRequest) => post<FollowUpsResponse>(endpoints.followUpProposalDecision(id, sid), body),
  withdrawFollowUp: (id: string, fid: string, body: WithdrawFollowUpRequest) => post<FollowUpsResponse>(endpoints.followUpWithdraw(id, fid), body),
  editFollowUp: (id: string, fid: string, body: EditFollowUpRequest) => patch<FollowUpsResponse>(endpoints.followUp(id, fid), body),
};

/** Why a staff AI call failed, in words. Every one says nothing was lost. */
export function staffAiFailure(error: unknown): string {
  const f = toApiFailure(error);
  if (f.network || f.status === 503 || f.status === undefined) return `${AI_ERROR_MESSAGES.unavailable.replace(', or answer the questions yourself', '')} Nothing was lost.`;
  if (f.code === 'JOB_ALREADY_RUNNING') return 'A draft is already being prepared. Wait a minute, then read the page again.';
  const reasons = f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message;
  return `${reasons} Nothing was lost.`;
}

/** A write that lost to someone else (409) or was refused, in words. */
export function staffDecisionProblem(error: unknown): { changed: boolean; lost: boolean; text: string } {
  const f = toApiFailure(error);
  // No answer, or a server fault: it may have been done, so "nothing was changed" is not said.
  if (isAnswerLost(error)) return { changed: false, lost: true, text: LOST_TEXT };
  if (f.code === 'CONFLICT') return { changed: true, lost: false, text: 'This changed since you opened it. It was read again; look at it and try again. Nothing was lost.' };
  const fields = f.error?.fieldErrors ? Object.values(f.error.fieldErrors).flat().join(' ') : '';
  return { changed: false, lost: false, text: `${f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : fields || f.message} Nothing was changed.` };
}

/** A failed job's own cause, with the submitter-facing "answer the questions yourself" removed. */
export function staffJobCause(cause: string): string {
  const staff = cause
    .replace(/,? or answer the questions yourself\./, '.')
    .replace(/ You can answer the questions yourself\./, '')
    .replace(' so it could not read your idea', '');
  return `${staff} Nothing was lost.`;
}
