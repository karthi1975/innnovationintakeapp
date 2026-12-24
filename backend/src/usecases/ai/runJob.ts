// The worker: runs one queued job. Called by the queue (in process locally, SQS in the cloud), at least once.
// A repeat of a job that is no longer queued does nothing. Whatever happens, the lock is released and
// the job ends `succeeded` or `failed`; the request's answers are never written here.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import { safeId, type MetadataEvent, type SafeId } from '@intake/shared/ports/logger';
import { isAiTaskJob, type AiJob, type AiJobStatus, type AiSuggestion } from '@intake/shared/ports/ai';
import type { LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { BriefPoint, PastComparison } from '@intake/shared/ports/doorBrief';
import type { HistoryEvent } from '@intake/shared/ports/models';
import type { SponsorRecord } from '@intake/shared/ports/sponsors';
import { isStaffTask } from '../../ai/registry.ts';
import { buildPrefillRequest, type PrefillDrop, type PrefillPayload, dropAlreadyAnswered, dropUnsupportedFollowUps, interpretPrefill, prefillTargets, summariseDrops } from '../../ai/tasks/prefill.ts';
import { answersSectionFromSource, buildDoorDraftAnswersRequest, buildDoorDraftBriefRequest, buildDoorDraftRequest, buildDoorDraftV2Request, doorDraftConfigFor, doorDraftTargets, doorDraftV2Payloads, interpretDoorDraftAnswers, interpretDoorDraftBrief, interpretDoorDraftV2 } from '../../ai/tasks/doorDraft.ts';
import { CHECKS_PROMPT_VERSION, checkNarrative, checkTargets, interpretChecks, isChecksTask } from '../../ai/tasks/aiChecks.ts';
import { descriptionTexts } from '@intake/shared/engine/checks/index';
import { suggestionId } from '../../ai/suggestionIds.ts';
import { loadSubmission } from '../submissions/access.ts';
import type { AiDeps } from './deps.ts';
import { draftRequirementOf } from './doorDraftScope.ts';
import { prepareStaffTask } from './staffTask.ts';
import { runIndexJob } from '../retrieval/indexRequest.ts';
import type { IndexRunDeps } from '../retrieval/deps.ts';
import { runRoutingAddsJob } from './routingAddsJob.ts';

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

/**
 * The most a doorDraft@2 job with past requests can spend on its model calls: the two calls run one after the other, each under its own
 * `jobBudgetMs`. (62 s each for 30 s and one retry, 124 s in all, well inside the job lock's `LOCK_TTL_SECONDS`.)
 */
export const doorDraftJobBudgetMs = (deadline: { attemptMs: number; retries: number }, calls: 1 | 2): number => calls * jobBudgetMs(deadline);

function emit(deps: AiDeps, level: 'info' | 'warn', job: AiJob, outcome: 'succeeded' | 'failed' | 'superseded', extra: Partial<AiJob>, drops?: DropSummary): void {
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
  const { inputText: _text, inputLines: _lines, pastContext: _past, ...rest } = job;
  void [_text, _lines, _past];
  return { ...rest, ...fields };
}

export async function runAiJob(deps: AiDeps & Pick<IndexRunDeps, 'retrieval'>, message: { submissionId: string; jobId: string }): Promise<void> {
  const job = await deps.aiJobs.getJob(message.submissionId, message.jobId);
  if (!job || job.status !== 'queued') return; // a repeat delivery, or nothing to do

  // Only one delivery gets queued -> running; a repeat of the message (at-least-once) stops here.
  const startedAt = deps.clock.now();
  if (!(await moveJob(deps, { ...job, status: 'running', startedAt }, 'queued'))) return;
  job.startedAt = startedAt;
  try {
    // A system task (ADR-A7): the same lock, states, deadline and metadata log, but no model call, no suggestion and no history event.
    if (!isAiTaskJob(job)) {
      const meta = await runIndexJob(deps, job);
      if (await moveJob(deps, ended(job, { status: 'succeeded', finishedAt: deps.clock.now(), ...meta }), 'running')) emit(deps, 'info', job, 'succeeded', meta);
      return;
    }
    // routingAdds (ADR-RA4): queued after Send and respondInfo, never requested. It reads the request itself and writes through the AI add gate;
    // the job ends `succeeded` (added, nothing to add, skipped) or `failed` (model error, invalid output, conflict), and a failure never reaches the requester.
    if (job.task === 'routingAdds') {
      const run = await runRoutingAddsJob(deps, job, generateWithin);
      if (await moveJob(deps, ended(job, { status: 'succeeded', finishedAt: deps.clock.now(), ...run.meta }), 'running')) emit(deps, 'info', job, run.superseded === true ? 'superseded' : 'succeeded', run.meta, run.drops);
      return;
    }
    const { ws, def } = await loadSubmission(deps, job.submissionId);
    let request: LlmRequest;
    let result: LlmResponse;
    let payloads: unknown[];
    let drops: DropSummary;
    // A checks run that had nothing to ask (no answer to challenge, or no description): no model call, no history line.
    let asked = true;
    // doorDraft@2 with past requests: the brief call failed (a code only); the answers were kept.
    let briefErrorCode: AiErrorCode | undefined;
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
      if (!door && isChecksTask(config)) {
        // C2, the AI layer (IR-A16): read the request's own saved text now; the checks are tied to a hash of it. The model call and the
        // evidence rules are the prefill ones; the result is checks (stored as a payload with no `value`), never a suggestion.
        const answers = (await deps.submissionReader.load(job.submissionId))?.answers ?? ws.answers;
        const targets = checkTargets(def, config, answers);
        const blocks = descriptionTexts(def, answers);
        if (targets.length === 0 || blocks.length === 0) {
          asked = false;
          request = { task: 'prefill', promptVersion: CHECKS_PROMPT_VERSION, messages: [], jsonSchema: {}, mode: deps.aiResponseFormat };
          result = { json: null, model: '', usage: { inputTokens: 0, outputTokens: 0 }, latencyMs: 0 };
          payloads = [];
          drops = summariseDrops([]);
        } else {
          const built = buildPrefillRequest({ targets, narrative: checkNarrative(blocks), mode: deps.aiResponseFormat, promptVersion: CHECKS_PROMPT_VERSION, ...(config.intro !== undefined ? { intro: config.intro } : {}), ...(config.deadline !== undefined ? { deadline: config.deadline } : {}) });
          request = built.request;
          result = await generateWithin(deps, request);
          const out = interpretChecks(result.json, built.keys, def, answers);
          payloads = out.items;
          drops = summariseDrops(out.drops);
        }
        scope = undefined;
      } else {
      const narrative = job.inputText ?? '';
      // Version 2 of the door draft (the task config says so): the brief and the comparisons come with the answers. Version 1 is untouched.
      const v2 = door && config.version === 2;
      const past = job.pastContext && job.pastContext.length > 0 ? job.pastContext : undefined;
      const targets = door ? doorDraftTargets(def, config) : [];
      let interpreted: { kept: PrefillPayload[]; brief: BriefPoint[]; comparisons: PastComparison[]; drops: PrefillDrop[] };
      if (v2 && past === undefined) {
        // Direct inference (no past request): one call, answers and brief, exactly as before.
        const built = buildDoorDraftV2Request({ targets, answers: answersSectionFromSource(narrative, job.inputLines), mode: deps.aiResponseFormat, ...(config.deadline !== undefined ? { deadline: config.deadline } : {}) });
        request = built.request;
        result = await generateWithin(deps, request);
        const out = interpretDoorDraftV2(result.json, built, job.contextRefs);
        // A drafted answer's value was checked against its question; it is an answer value.
        interpreted = { kept: out.answers as PrefillPayload[], brief: out.brief, comparisons: out.comparisons, drops: out.drops };
      } else if (v2 && past !== undefined) {
        // With past requests: two calls. A (answers) never carries a past request, so past text cannot influence an answer by construction.
        const answers = answersSectionFromSource(narrative, job.inputLines);
        const a = buildDoorDraftAnswersRequest({ targets, answers, mode: deps.aiResponseFormat, ...(config.deadline !== undefined ? { deadline: config.deadline } : {}) });
        request = a.request;
        const callA = await generateWithin(deps, request); // a failure here fails the job, as for any task
        const outA = interpretDoorDraftAnswers(callA.json, a);
        result = callA;
        let brief: BriefPoint[] = [];
        let comparisons: PastComparison[] = [];
        let briefDrops: PrefillDrop[] = [];
        try {
          const b = buildDoorDraftBriefRequest({ answers, past, mode: deps.aiResponseFormat, ...(config.deadline !== undefined ? { deadline: config.deadline } : {}) });
          const callB = await generateWithin(deps, b.request);
          const outB = interpretDoorDraftBrief(callB.json, b, job.contextRefs);
          brief = outB.brief;
          comparisons = outB.comparisons;
          briefDrops = outB.drops;
          result = { ...callA, usage: { inputTokens: callA.usage.inputTokens + callB.usage.inputTokens, outputTokens: callA.usage.outputTokens + callB.usage.outputTokens }, latencyMs: callA.latencyMs + callB.latencyMs };
        } catch (error) {
          // The brief and the comparisons are absent; the drafted answers stand. The job succeeds and says why, as a code only.
          briefErrorCode = error instanceof LlmError ? error.errorCode : 'unavailable';
        }
        interpreted = { kept: outA.answers as PrefillPayload[], brief, comparisons, drops: [...outA.drops, ...briefDrops] };
      } else {
        const built = door
          ? buildDoorDraftRequest({ targets, source: narrative, mode: deps.aiResponseFormat, ...(past ? { past } : {}) })
          : buildPrefillRequest({ targets: prefillTargets(def, config), narrative, mode: deps.aiResponseFormat, ...(config.intro !== undefined ? { intro: config.intro } : {}), ...(config.deadline !== undefined ? { deadline: config.deadline } : {}) });
        request = built.request;
        result = await generateWithin(deps, request);
        const out = interpretPrefill(result.json, built.keys, narrative, built.keys.some((k) => k.question.type === 'approvedSponsor') ? await sponsorsToMatch(deps) : undefined, door ? job.inputLines : undefined);
        interpreted = { ...out, brief: [], comparisons: [] };
      }
      // The person may have typed while the model worked, so "already answered" is judged on what is saved now.
      const current = (await deps.submissionReader.load(job.submissionId))?.answers ?? ws.answers;
      // A door draft is judged on the door's own answers (door questions are stored apart from the request's).
      const saved = door ? { ...current, ...(await deps.doors.load(job.submissionId)).answers.answers } : current;
      // HCI rule 2: nothing is suggested for a question that already has an answer.
      const fresh = dropAlreadyAnswered({ kept: interpreted.kept, saved });
      // A follow-up is suggested only where the person would see it (D-54), judged on the same saved answers.
      const supported = dropUnsupportedFollowUps({ kept: fresh.kept, def, saved });
      payloads =
        v2 && requirementId !== undefined
          ? doorDraftV2Payloads({ answers: supported.kept, brief: interpreted.brief, comparisons: interpreted.comparisons }, requirementId)
          : supported.kept.map((payload) => (requirementId !== undefined ? { ...payload, requirementId } : payload));
      drops = summariseDrops([...interpreted.drops, ...fresh.drops, ...supported.drops]);
      scope = requirementId;
      }
    }
    const dropped = drops.total;

    const suggestions: AiSuggestion[] = payloads.map((payload, i) => ({
      id: suggestionId(job.id, i + 1),
      submissionId: job.submissionId,
      jobId: job.id,
      task: job.task,
      payload,
      verified: true, // an unverified quote is dropped above, never stored
      ...(job.contextRefs !== undefined ? { contextRefs: job.contextRefs } : {}),
    }));
    // A job that was settled as lost while it worked writes nothing; and if it is settled between here and its last write, what it wrote
    // is taken back below, so a job never ends both failed and with live suggestions.
    if ((await deps.aiJobs.getJob(job.submissionId, job.id))?.status !== 'running') return;
    await deps.aiSuggestions.putMany(suggestions);
    // A staff draft is replaced only by a newer draft: a run that kept nothing leaves the earlier one for the person to deal with.
    if (suggestions.length > 0 || !isStaffTask(job.task)) await deps.aiSuggestions.supersedePending(ws.id, job.task, job.id, scope);

    const meta = {
      model: result.model,
      promptVersion: request.promptVersion,
      tokensIn: result.usage.inputTokens,
      tokensOut: result.usage.outputTokens,
      dropped,
      // The count the screen may call "words not found": one reason only. `dropped` above counts all of them (ADR-E7).
      ...(job.task === 'doorDraft' && drops.by.quote > 0 ? { leftOut: drops.by.quote } : {}),
      latencyMs: result.latencyMs,
      ...(briefErrorCode !== undefined ? { errorCode: briefErrorCode } : {}),
    };
    if (!asked) {
      if (await moveJob(deps, ended(job, { status: 'succeeded', finishedAt: deps.clock.now(), dropped: 0 }), 'running')) emit(deps, 'info', job, 'succeeded', { dropped: 0 });
      else await retractIfFailed(deps, job);
    } else if (await moveJob(deps, ended(job, { status: 'succeeded', finishedAt: deps.clock.now(), ...meta }), 'running')) {
      emit(deps, 'info', job, 'succeeded', meta, drops);
      await recordGenerated(deps, ws, job, meta, drops);
    } else {
      await retractIfFailed(deps, job);
    }
  } catch (error) {
    const errorCode: AiErrorCode = error instanceof LlmError ? error.errorCode : 'unavailable';
    if (await moveJob(deps, ended(job, { status: 'failed', finishedAt: deps.clock.now(), errorCode }), 'running')) emit(deps, 'warn', job, 'failed', { errorCode });
    await retractIfFailed(deps, job).catch(() => undefined);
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
/** A job never ends both failed and with live suggestions: when the stored job is failed, whatever it wrote is taken back. */
async function retractIfFailed(deps: AiDeps, job: AiJob): Promise<void> {
  if ((await deps.aiJobs.getJob(job.submissionId, job.id))?.status === 'failed') await deps.aiSuggestions.retractJob(job.submissionId, job.id);
}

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
