// The worker: runs one queued job. Called by the queue (in process locally, SQS in the cloud), at least once.
// A repeat of a job that is no longer queued does nothing. Whatever happens, the lock is released and
// the job ends `succeeded` or `failed`; the request's answers are never written here.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import { safeId, type MetadataEvent, type SafeId } from '@intake/shared/ports/logger';
import { isAiTaskJob, type AiJob, type AiJobStatus, type AiSuggestion } from '@intake/shared/ports/ai';
import type { LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { HistoryEvent } from '@intake/shared/ports/models';
import type { SponsorRecord } from '@intake/shared/ports/sponsors';
import { isStaffTask } from '../../ai/registry.ts';
import { buildPrefillRequest, dropAlreadyAnswered, dropUnsupportedFollowUps, interpretPrefill, prefillTargets, summariseDrops } from '../../ai/tasks/prefill.ts';
import { buildDoorDraftRequest, doorDraftConfigFor, doorDraftTargets } from '../../ai/tasks/doorDraft.ts';
import { suggestionId } from '../../ai/suggestionIds.ts';
import { loadSubmission } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import { draftRequirementOf } from './doorDraftScope.ts';
import { prepareStaffTask } from './staffTask.ts';
import { runIndexJob } from '../retrieval/indexRequest.ts';
import type { IndexRunDeps } from '../retrieval/deps.ts';

/** The list the model's names are matched to; undefined in the test directory mode (a typed name is suggested, as for a person). */
async function sponsorsToMatch(deps: AiDeps): Promise<SponsorRecord[] | undefined> {
  if (deps.capabilities.sponsorDirectoryForTesting === true) return undefined;
  return deps.sponsors.list();
}

const trySafe = (value: string): SafeId | undefined => {
  try {
    return safeId(value.replace(/@/g, '.'));
  } catch {
    return undefined;
  }
};

type DropSummary = ReturnType<typeof summariseDrops>;

function emit(deps: AiDeps, level: 'info' | 'warn', job: AiJob, outcome: 'succeeded' | 'failed', extra: Partial<AiJob>, drops?: DropSummary): void {
  const id = trySafe(job.id);
  if (!id) return;
  const model = extra.model !== undefined ? trySafe(extra.model) : undefined;
  const promptVersion = extra.promptVersion !== undefined ? trySafe(extra.promptVersion) : undefined;
  const event: MetadataEvent = {
    kind: 'aiJob',
    task: job.task,
    jobId: id,
    outcome,
    ...(extra.errorCode !== undefined ? { errorCode: extra.errorCode } : {}),
    ...(model ? { model } : {}),
    ...(promptVersion ? { promptVersion } : {}),
    ...(extra.tokensIn !== undefined ? { tokensIn: extra.tokensIn } : {}),
    ...(extra.tokensOut !== undefined ? { tokensOut: extra.tokensOut } : {}),
    ...(extra.dropped !== undefined ? { dropped: extra.dropped } : {}),
    ...(drops ? { droppedBy: drops.by, droppedQuestionIds: drops.questionIds.flatMap((q) => trySafe(q) ?? []) } : {}),
    ...(extra.latencyMs !== undefined ? { latencyMs: extra.latencyMs } : {}),
  };
  try {
    deps.logger[level](event);
  } catch {
    /* logging never throws */
  }
}

/** The job as stored once it ends: the text it worked on is gone. */
function ended(job: AiJob, fields: Partial<AiJob>): AiJob {
  const { inputText: _text, ...rest } = job;
  void _text;
  return { ...rest, ...fields };
}

export async function runAiJob(deps: AiDeps & Pick<IndexRunDeps, 'retrieval'>, message: { submissionId: string; jobId: string }): Promise<void> {
  const job = await deps.aiJobs.getJob(message.submissionId, message.jobId);
  if (!job || job.status !== 'queued') return; // a repeat delivery, or nothing to do

  // Only one delivery gets queued -> running; a repeat of the message (at-least-once) stops here.
  if (!(await moveJob(deps, { ...job, status: 'running' }, 'queued'))) return;
  try {
    // A system task (ADR-A7): the same lock, states, deadline and metadata log, but no model call, no suggestion and no history event.
    if (!isAiTaskJob(job)) {
      const meta = await runIndexJob(deps, job);
      if (await moveJob(deps, ended(job, { status: 'succeeded', finishedAt: deps.clock.now(), ...meta }), 'running')) emit(deps, 'info', job, 'succeeded', meta);
      return;
    }
    const { ws, def } = await loadSubmission(deps, job.submissionId);
    let request: LlmRequest;
    let result: LlmResponse;
    let payloads: unknown[];
    let drops: DropSummary;
    // What a later job of the same task replaces: a door draft belongs to one requirement, a domain score to one domain.
    let scope: string | undefined;
    if (isStaffTask(job.task)) {
      // T23: the score, the summary and the follow-up questions are made from the request's own answers, read now.
      const staff = await prepareStaffTask(deps, job, ws, def);
      request = staff.request;
      result = await deps.llm.generate(request);
      const out = staff.interpret(result.json);
      payloads = out.payloads;
      drops = summariseDrops(out.drops);
      scope = staff.scope;
    } else {
      const door = job.task === 'doorDraft';
      const config = door ? (job.domain !== undefined ? doorDraftConfigFor(def, job.domain) : undefined) : job.task === 'prefill' ? def.aiTasks.find((c) => c.kind === 'prefill') : undefined;
      if (!config) throw new Error('task not available');
      const requirementId = door ? draftRequirementOf(def, config)?.id : undefined;
      if (door && requirementId === undefined) throw new Error('door no longer asks the target view');
      // Queued while the request was in a stage that offers this help, landing after it moved on: no model call, no suggestions.
      if (!config.stages.includes(ws.stage)) throw new Error('stage no longer offers this task');
      const narrative = job.inputText ?? '';
      const built = door
        ? buildDoorDraftRequest({ targets: doorDraftTargets(def, config), source: narrative, mode: deps.aiResponseFormat })
        : buildPrefillRequest({ targets: prefillTargets(def, config), narrative, mode: deps.aiResponseFormat, ...(config.intro !== undefined ? { intro: config.intro } : {}), ...(config.deadline !== undefined ? { deadline: config.deadline } : {}) });
      request = built.request;

      result = await generateWithin(deps, request);
      const interpreted = interpretPrefill(result.json, built.keys, narrative, built.keys.some((k) => k.question.type === 'approvedSponsor') ? await sponsorsToMatch(deps) : undefined);
      // The person may have typed while the model worked, so "already answered" is judged on what is saved now.
      const current = (await deps.submissionReader.load(job.submissionId))?.answers ?? ws.answers;
      // A door draft is judged on the door's own answers (door questions are stored apart from the request's).
      const saved = door ? { ...current, ...(await deps.doors.load(job.submissionId)).answers.answers } : current;
      // HCI rule 2: nothing is suggested for a question that already has an answer.
      const fresh = dropAlreadyAnswered({ kept: interpreted.kept, saved });
      // A follow-up is suggested only where the person would see it (D-54), judged on the same saved answers.
      const supported = dropUnsupportedFollowUps({ kept: fresh.kept, def, saved });
      payloads = supported.kept.map((payload) => (requirementId !== undefined ? { ...payload, requirementId } : payload));
      drops = summariseDrops([...interpreted.drops, ...fresh.drops, ...supported.drops]);
      scope = requirementId;
    }
    const dropped = drops.total;

    const suggestions: AiSuggestion[] = payloads.map((payload, i) => ({
      id: suggestionId(job.id, i + 1),
      submissionId: job.submissionId,
      jobId: job.id,
      task: job.task,
      payload,
      verified: true, // an unverified quote is dropped above, never stored
    }));
    await deps.aiSuggestions.putMany(suggestions);
    // A staff draft is replaced only by a newer draft: a run that kept nothing leaves the earlier one for the person to deal with.
    if (suggestions.length > 0 || !isStaffTask(job.task)) await deps.aiSuggestions.supersedePending(ws.id, job.task, job.id, scope);

    const meta = {
      model: result.model,
      promptVersion: request.promptVersion,
      tokensIn: result.usage.inputTokens,
      tokensOut: result.usage.outputTokens,
      dropped,
      latencyMs: result.latencyMs,
    };
    if (await moveJob(deps, ended(job, { status: 'succeeded', finishedAt: deps.clock.now(), ...meta }), 'running')) {
      emit(deps, 'info', job, 'succeeded', meta, drops);
      await recordGenerated(deps, ws, job, meta, drops);
    }
  } catch (error) {
    const errorCode: AiErrorCode = error instanceof LlmError ? error.errorCode : 'unavailable';
    if (await moveJob(deps, ended(job, { status: 'failed', finishedAt: deps.clock.now(), errorCode }), 'running')) emit(deps, 'warn', job, 'failed', { errorCode });
  } finally {
    // Only this job's own lock: if it expired and another job took it, that one stays.
    await deps.aiJobs.releaseLock(job.submissionId, job.task, job.domain, job.id);
  }
}

/** The client's back-off before a retry (OpenAiHipaaClient `BACKOFF_MS`; a test keeps the two equal through the 62 s budget). */
const RETRY_BACKOFF_MS = 750;

/**
 * The model call under the task's own deadline (ADR-R10). The client aborts each attempt itself; this is the backstop for a client
 * that never answers, so the job always ends by `attemptMs * (retries + 1) + back-off + 1250 ms` (62 s for 30 s and 1 retry).
 * Without a deadline on the request the call is untouched.
 */
export function jobBudgetMs(deadline: { attemptMs: number; retries: number }): number {
  return deadline.attemptMs * (deadline.retries + 1) + RETRY_BACKOFF_MS * (2 ** deadline.retries - 1) + 1250;
}

async function generateWithin(deps: AiDeps, request: LlmRequest): Promise<LlmResponse> {
  if (request.deadline === undefined) return deps.llm.generate(request);
  const call = deps.llm.generate(request);
  call.catch(() => undefined); // a late failure after the deadline is not an unhandled rejection
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new LlmError('timeout')), jobBudgetMs(request.deadline!));
  });
  try {
    return await Promise.race([call, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** One conditional job write. False when the job was no longer in the state this worker expected (a repeat or a late worker). */
async function moveJob(deps: AiDeps, next: AiJob, expected: AiJobStatus): Promise<boolean> {
  try {
    await deps.aiJobs.updateJob(next, expected);
    return true;
  } catch (error) {
    if (error instanceof ConflictError) return false;
    throw error;
  }
}

/**
 * The request's history shows that AI produced suggestions: metadata only (task, model, prompt version, tokens, who asked,
 * and why suggestions were dropped as reason codes and question ids), never text. It is a separate event item and does not
 * touch the request's version, so a person typing is never made to conflict by a job finishing. A failed write here never
 * changes the job's outcome.
 */
async function recordGenerated(deps: AiDeps, ws: { id: string; typeId: string }, job: AiJob, meta: { model: string; promptVersion: string; tokensIn: number; tokensOut: number; dropped: number }, drops: DropSummary): Promise<void> {
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: deps.clock.now(),
    actor: { oid: 'system:ai', name: 'AI assistant' },
    action: 'ai.generated',
    ...(job.domain !== undefined ? { domain: job.domain } : {}),
    visibility: 'staff',
    detail: { task: job.task, jobId: job.id, model: meta.model, promptVersion: meta.promptVersion, tokensIn: meta.tokensIn, tokensOut: meta.tokensOut, dropped: meta.dropped, droppedBy: drops.by, droppedQuestionIds: drops.questionIds, requestedBy: job.requestedBy },
  };
  try {
    await deps.submissionWriter.appendEvent(ws.id, event);
  } catch {
    /* the job succeeded; a missing history line is not worth failing it */
  }
}
