// The routingAdds job (ARCH ai-routing-adds 2.1 to 2.4, ADR-RA3, RA4, RA9, RA13; D-78 to D-81): queued after Send and after the reply to
// "more information", run by the worker. One model call at most may ADD IT domains the answers missed; the rules stay the floor.
//
// Queueing is best effort and never reaches the requester: `queueRoutingAddsJob` never throws and never waits. The job reads the request
// as it is NOW (never `job.inputText`), so it can never act on stale answers. It is never requestable: `requestJob.ts` refuses the kind
// first, the request schema does not list it and no policy action allows it.
//
// Logs and history carry ids, counts and codes only: never request text, a prompt, a quote or the model's sentence.
import type { AiTaskConfig, Definition, DomainId } from '@intake/shared/definitions/types';
import type { AiJob } from '@intake/shared/ports/ai';
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { HistoryEvent } from '@intake/shared/ports/models';
import type { AiDropCounts, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { dropOf } from '../../ai/drops.ts';
import { summariseDrops } from '../../ai/tasks/prefill.ts';
import { buildRoutingAddsRequest, interpretRoutingAdds, prepareRoutingAdds, ROUTING_ADDS_PROMPT_VERSION, routingAddsHash, type RoutingAddsContext } from '../../ai/tasks/routingAdds.ts';
import { loadSubmission, type LoadedSubmission } from '../submissions/access.ts';
import { loadAllHistory } from '../submissions/response.ts';
import { applyAiRoutingAdds, LockNotHeldError, SYSTEM_AI_ACTOR, type AiRoutingAdd } from '../workspace/aiRoutingAdds.ts';
import { aiBlockedOf } from '../workspace/routingChange.ts';
import { currentRouting } from '../workspace/routingState.ts';
import type { IndexQueueParts } from '../retrieval/deps.ts';
import type { SubmissionDeps } from '../submissions/deps.ts';
import { LOCK_TTL_SECONDS, type AiDeps } from './deps.ts';
import { epochSeconds } from './shared.ts';

const TASK = 'routingAdds' as const;

/** ARCH 2.3: 30 s per attempt and one retry, so the job ends by 62 s. A task config may set its own. */
export const ROUTING_ADDS_DEFAULT_DEADLINE = { attemptMs: 30_000, retries: 1 } as const;
/** ARCH 2.3: after a version conflict the same reply is judged again on the reloaded request, at most this many attempts in all. */
export const ROUTING_ADDS_MAX_ATTEMPTS = 3;
/** The cap when the task config does not name one (ARCH 3.5). */
const DEFAULT_MAX_ITEMS = 2;

export const routingAddsTaskOf = (def: Pick<Definition, 'aiTasks'>): AiTaskConfig | undefined => def.aiTasks.find((t) => t.kind === TASK);

// ---------------------------------------------------------------------------------------------------------------------
// Queueing (after the commit of Send or respondInfo)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Queues one routingAdds job when the definition has the task and its `runAfter` names this transition. Never throws and never waits for
 * the job: Send must not fail, or be slow, because of it. Does nothing without the job store and queue, or while a routingAdds job of this
 * request holds the lock (the running job reads the request at apply time, so the next trigger or that job covers it). A definition
 * without the task is untouched.
 */
export async function queueRoutingAddsJob(deps: Pick<SubmissionDeps, 'clock' | 'ids'> & IndexQueueParts, requestedBy: string, submissionId: string, def: Pick<Definition, 'aiTasks'>, transitionId: string): Promise<void> {
  const config = routingAddsTaskOf(def);
  if (!config || config.runAfter?.includes(transitionId) !== true || !deps.aiJobs || !deps.jobQueue) return;
  const { aiJobs, jobQueue } = deps;
  try {
    const now = deps.clock.now();
    const jobId = deps.ids.ulid();
    if (!(await aiJobs.acquireLock(submissionId, TASK, undefined, LOCK_TTL_SECONDS, epochSeconds(now), jobId))) return;
    // No `inputText`: the job reads the saved request when it runs.
    const job: AiJob = { id: jobId, submissionId, task: TASK, status: 'queued', requestedBy, createdAt: now };
    try {
      await aiJobs.createJob(job);
      await jobQueue.enqueue({ submissionId, jobId });
    } catch {
      await aiJobs.releaseLock(submissionId, TASK, undefined, jobId);
    }
  } catch {
    /* best effort: a miss falls back to the manual path (the coordinator adds a domain) */
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------------------------------------------------

type DropSummary = ReturnType<typeof summariseDrops>;

/** What the worker records on the job and in the metadata log once the job ends `succeeded`. */
export interface RoutingAddsRun {
  /** True when the job no longer held the lock and ended quietly: nothing was written, no check was recorded, the log says `superseded`. */
  superseded?: true;
  meta: Partial<Pick<AiJob, 'model' | 'promptVersion' | 'tokensIn' | 'tokensOut' | 'latencyMs'>> & { dropped: number };
  drops: DropSummary;
}

export type RoutingAddsOutcome = 'added' | 'none' | 'skipped' | 'failed' | 'conflict';

/** The model call under the task's deadline (injected by the worker: it owns the budget timer). */
export type Generate = (deps: AiDeps, request: LlmRequest) => Promise<LlmResponse>;

/** The model a task setting names: `default` leaves the client's own model; `alternate` is the configured second one, or the job fails `not_configured`. */
export function modelFor(setting: 'default' | 'alternate', alternateModel: string | undefined): string | undefined {
  if (setting === 'default') return undefined;
  if (alternateModel === undefined || alternateModel.trim() === '') throw new LlmError('not_configured');
  return alternateModel;
}

/** The request as the model sees it: routed domains by the effective result, blocked domains, the requester's open kept checks. */
function contextOf(loaded: LoadedSubmission): RoutingAddsContext {
  const { ws, def } = loaded;
  return {
    def,
    answers: ws.answers,
    routed: currentRouting(def, ws).results.filter((r) => r.final === true).map((r) => r.domain),
    blocked: aiBlockedOf(ws),
    keptCheckQuestionIds: (ws.routing?.checkKept ?? []).filter((k) => k.dismissedAt === undefined).map((k) => k.questionId),
  };
}

/** The input hash of the newest check that finished without an error (a failed, conflicted or stage-skipped one must not hide the request from the next try). */
async function lastCompletedHash(deps: AiDeps, id: string): Promise<string | undefined> {
  const events = await loadAllHistory(deps, id, true);
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const e = events[i]!;
    if (e.action !== 'routing.aiChecked') continue;
    const outcome = e.detail?.['outcome'];
    const hash = e.detail?.['inputHash'];
    // A check cut short because the request left the task's stages did not finish: its text was never judged (or its reply was dropped), so the next job must run.
    if (outcome === 'skipped' && e.detail?.['reason'] === 'stageChanged') continue;
    if ((outcome === 'added' || outcome === 'none' || outcome === 'skipped') && typeof hash === 'string') return hash;
  }
  return undefined;
}

interface Checked {
  outcome: RoutingAddsOutcome;
  reason?: string;
  added?: DomainId[];
  inputHash?: string;
  errorCode?: AiErrorCode;
  drops?: DropSummary;
  call?: { request: LlmRequest; reply: LlmResponse };
}

/** One staff-only `routing.aiChecked` event per job: outcome, counts and codes. Never text. A failed write never changes the job's outcome. */
async function recordChecked(deps: AiDeps, loaded: LoadedSubmission, job: AiJob, c: Checked): Promise<void> {
  const { ws } = loaded;
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: deps.clock.now(),
    actor: { ...SYSTEM_AI_ACTOR },
    action: 'routing.aiChecked',
    visibility: 'staff',
    detail: {
      jobId: job.id,
      outcome: c.outcome,
      ...(c.reason !== undefined ? { reason: c.reason } : {}),
      added: c.added?.length ?? 0,
      ...(c.added && c.added.length > 0 ? { addedDomains: c.added } : {}),
      ...(c.drops ? { droppedBy: c.drops.by as AiDropCounts, dropped: c.drops.total } : {}),
      ...(c.inputHash !== undefined ? { inputHash: c.inputHash } : {}),
      promptVersion: ROUTING_ADDS_PROMPT_VERSION,
      ...(c.call ? { model: c.call.reply.model, tokensIn: c.call.reply.usage.inputTokens, tokensOut: c.call.reply.usage.outputTokens, latencyMs: c.call.reply.latencyMs } : {}),
      ...(c.errorCode !== undefined ? { errorCode: c.errorCode } : {}),
    },
  };
  try {
    await deps.submissionWriter.appendEvent(ws.id, event);
  } catch {
    /* the job's own outcome stands */
  }
}

/**
 * True while this job may act on the request: it holds the lock, or the lock is free (it ran out by the clock, with no newer job)
 * and this job takes it again. False when a newer job holds it: that job reads the request as it is now and covers it.
 */
async function holdsLock(deps: AiDeps, job: AiJob): Promise<boolean> {
  const now = epochSeconds(deps.clock.now());
  const owner = await deps.aiJobs.lockOwner(job.submissionId, TASK, undefined, now);
  if (owner === job.id) return true;
  if (owner !== null) return false;
  return deps.aiJobs.acquireLock(job.submissionId, TASK, undefined, LOCK_TTL_SECONDS, now, job.id);
}

/** Raised after the third conflict: the job ends `failed` (the coordinator line "AI could not check this request"). */
class ConflictExhausted extends Error {
  constructor() {
    super('conflict');
    this.name = 'ConflictExhausted';
  }
}

/**
 * Runs one routingAdds job (ARCH 2.1 step 4). Returns for every ending that is not a failure (added, nothing to add, skipped);
 * throws for a failure (model error, invalid output, conflict exhausted) after recording it, so the worker ends the job `failed`.
 */
export async function runRoutingAddsJob(deps: AiDeps, job: AiJob, generate: Generate): Promise<RoutingAddsRun> {
  let loaded = await loadSubmission(deps, job.submissionId);
  const config = routingAddsTaskOf(loaded.def);
  if (!config) throw new Error('task not available');
  const setting = config.modelSetting ?? 'default';
  let call: { request: LlmRequest; reply: LlmResponse } | undefined;
  let hash: string | undefined;
  let recorded = false;
  // A job that lost the lock writes nothing, not even a check: the job that holds it owns the request's AI state.
  const superseded = (): RoutingAddsRun => ({ superseded: true, drops: summariseDrops([]), meta: { dropped: 0 } });
  const finish = async (c: Checked, wrote = false): Promise<RoutingAddsRun> => {
    // Whatever the ending, a job that lost the lock leaves the state to the job that holds it (unless it already wrote its add).
    if (!wrote && !(await holdsLock(deps, job))) {
      recorded = true;
      return superseded();
    }
    recorded = true;
    await recordChecked(deps, loaded, job, { ...c, ...(call ? { call } : {}), ...(hash !== undefined ? { inputHash: hash } : {}) });
    const drops = c.drops ?? summariseDrops([]);
    return {
      drops,
      meta: {
        dropped: drops.total,
        ...(call ? { model: call.reply.model, promptVersion: call.request.promptVersion, tokensIn: call.reply.usage.inputTokens, tokensOut: call.reply.usage.outputTokens, latencyMs: call.reply.latencyMs } : {}),
      },
    };
  };

  try {
    if (!(await holdsLock(deps, job))) {
      recorded = true;
      return superseded();
    }
    // Only the candidates' criteria and the request text go to the model; the model name follows the task's setting (ADR-RA13).
    const model = modelFor(setting, deps.alternateModel);
    const maxItems = config.maxItems ?? DEFAULT_MAX_ITEMS;
    let extraDrops = summariseDrops([]);
    for (let attempt = 1; attempt <= ROUTING_ADDS_MAX_ATTEMPTS; attempt += 1) {
      // The stage gate, at the start and again on every re-plan (the commit is guarded by the version too).
      if (!config.stages.includes(loaded.ws.stage)) return await finish({ outcome: 'skipped', reason: 'stageChanged' });
      const prepared = prepareRoutingAdds(contextOf(loaded));
      if (!prepared) return await finish({ outcome: 'none', reason: 'nothingToConsider' });
      if (call === undefined) {
        hash = routingAddsHash(prepared, setting);
        if ((await lastCompletedHash(deps, job.submissionId)) === hash) return await finish({ outcome: 'skipped', reason: 'unchanged' });
        const request = buildRoutingAddsRequest({ prepared, mode: deps.aiResponseFormat, ...(model !== undefined ? { model } : {}), deadline: config.deadline ?? ROUTING_ADDS_DEFAULT_DEADLINE });
        // One call per job: a conflict below judges this same reply again on the reloaded request.
        call = { request, reply: await generate(deps, request) };
      }
      const result = interpretRoutingAdds(call.reply.json, prepared, { maxItems });
      extraDrops = summariseDrops(result.drops);
      if (result.adds.length === 0) return await finish({ outcome: 'none', reason: result.overCap ? 'overCap' : 'noAdds', drops: extraDrops });

      const adds: AiRoutingAdd[] = result.adds.map((a) => ({
        domains: a.domains,
        ai: { jobId: job.id, criterionId: a.criterionId, criterionText: a.criterionText, ...(a.criterionShort !== undefined ? { criterionShort: a.criterionShort } : {}), evidence: a.evidence, inference: a.inference, confidence: a.confidence, ...(a.prerequisiteBy !== undefined ? { prerequisiteBy: a.prerequisiteBy } : {}) },
      }));
      // The model may have taken a while: confirm the lock again before writing (a lost lock ends the job quietly).
      if (!(await holdsLock(deps, job))) {
        recorded = true;
        return superseded();
      }
      const applied = await applyAiRoutingAdds(deps, SYSTEM_AI_ACTOR, job.submissionId, { jobId: job.id, expectedVersion: loaded.ws.version, adds });
      if (applied.status === 'conflict') {
        loaded = await loadSubmission(deps, job.submissionId);
        continue;
      }
      const drops = summariseDrops([...result.drops, ...applied.dropped.map((d) => dropOf(d.reason))]);
      if (applied.status === 'applied') return await finish({ outcome: 'added', added: applied.added, drops }, true);
      return await finish({ outcome: applied.reason === 'nothingToAdd' ? 'none' : 'skipped', reason: applied.reason, drops });
    }
    recorded = true;
    await recordChecked(deps, loaded, job, { outcome: 'conflict', drops: extraDrops, ...(call ? { call } : {}), ...(hash !== undefined ? { inputHash: hash } : {}) });
    throw new ConflictExhausted();
  } catch (error) {
    if (error instanceof LockNotHeldError && !recorded) {
      // The lock went between the check above and the write: the same quiet ending.
      return superseded();
    }
    if (!recorded) {
      const errorCode: AiErrorCode = error instanceof LlmError ? error.errorCode : 'unavailable';
      await recordChecked(deps, loaded, job, { outcome: 'failed', errorCode, ...(hash !== undefined ? { inputHash: hash } : {}) });
    }
    throw error;
  }
}
