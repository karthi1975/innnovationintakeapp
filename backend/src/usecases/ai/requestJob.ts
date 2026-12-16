// POST /api/submissions/{id}/ai-jobs: policy, then the lock, then a queued job. The model is not called here.
import { MAX_NARRATIVE_LENGTH, type RequestAiJobRequest, type RequestAiJobResponse } from '@intake/shared/api/ai';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { isImplemented, isStaffTask, isSystemQueued } from '../../ai/registry.ts';
import { descriptionTexts } from '@intake/shared/engine/checks/index';
import { isChecksTask } from '../../ai/tasks/aiChecks.ts';
import { NARRATIVE_QUESTION_ID } from '../../ai/tasks/prefill.ts';
import { authorize, loadSubmission } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import { actionFor } from './shared.ts';
import { requestStaffTask } from './staffTask.ts';
import { startAiJob } from './startJob.ts';

export async function requestAiJob(deps: AiDeps, actor: AuthContext, id: string, input: RequestAiJobRequest): Promise<RequestAiJobResponse> {
  const { task } = input;
  // A kind only the system queues is refused first, before any other check, for every caller (ADR-RA9). Nothing is queued or locked.
  if (isSystemQueued(task)) throw invalid('That kind of AI help cannot be asked for.', { task: ['That kind of AI help cannot be asked for.'] });
  const { ws, def } = await loadSubmission(deps, id);
  // A door draft is asked for from its own door route, which knows the requirement.
  if (task === 'doorDraft') throw invalid('Ask for a draft from the IT domain requirement itself.', { task: ['Ask for a draft from the IT domain requirement itself.'] });

  // 1. Who, and in which stage (the policy). A stranger learns nothing else.
  if (task === 'domainScore' && input.domain === undefined) throw invalid('Say which domain to score.', { domain: ['Choose a domain.'] });
  authorize(actionFor(task), actor, { def, submission: ws, ...(input.domain !== undefined ? { domain: input.domain } : {}) });

  // 2. A staff task (T23) works from the request's own answers, not from text sent with the call.
  if (isStaffTask(task)) return requestStaffTask(deps, actor, { ws, def }, input);

  // 3. Whether this build and this request type offer that help.
  const config = def.aiTasks.find((c) => c.kind === task);
  if (!isImplemented(task) || !config) {
    throw new DomainError('REQUIREMENT_UNMET', 'This kind of AI help is not available yet.', { blockedBy: ['This kind of AI help is not available yet.'] });
  }
  if (!config.stages.includes(ws.stage)) {
    throw new DomainError('WRONG_STAGE', 'AI help is not available at this stage of the request.', { blockedBy: ['AI help is not available at this stage of the request.'] });
  }

  // 3b. A prefill task that only raises checks (C2, IR-A16) reads the request's own saved text when it runs: nothing is sent with the call.
  if (task === 'prefill' && isChecksTask(config)) {
    if (descriptionTexts(def, ws.answers).length === 0) throw invalid('Write your description first.', { narrative: ['There is no description to check yet.'] });
    return startAiJob(deps, actor, ws.id, task, undefined, '');
  }

  // 4. The text to work on (prefill).
  const sent = input.narrative?.trim();
  const saved = ws.answers[NARRATIVE_QUESTION_ID];
  const narrative = sent !== undefined && sent !== '' ? sent : typeof saved === 'string' ? saved.trim() : '';
  if (narrative === '') throw invalid('Write your idea in your own words first.', { narrative: ['Write a few sentences about your idea, then ask for suggestions.'] });
  if (narrative.length > MAX_NARRATIVE_LENGTH) {
    throw invalid('Your text is too long for suggestions.', { narrative: [`Shorten it to ${MAX_NARRATIVE_LENGTH} characters or fewer.`] });
  }

  // 5. One job per (request, task) at a time.
  return startAiJob(deps, actor, ws.id, task, input.domain, narrative);
}
