// A job that was lost in a restart: a worker that died while `running`, or a queue that forgot a `queued` job. Nothing else would ever end
// it or clear the request text it holds, so it is settled wherever it is met once its lock has certainly run out: when it is asked about, when
// its request's jobs or suggestions are read, and when the same request starts a new job. A job that is alive ends well inside
// `LOCK_TTL_SECONDS` (see `doorDraftJobBudgetMs`); its age is counted from when it started to run (`startedAt`), so one that waited long in the
// queue is not taken for lost while it works. The write is conditional on the status seen, so a worker that is merely late wins.
// The hosted server runs one process with one in-memory queue, so at its start EVERY job still `queued` or `running` is lost whatever its
// age; `settleLostJobsEverywhere(deps, { all: true })` settles them all, within a time limit.
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiJob } from '@intake/shared/ports/ai';
import { LOCK_TTL_SECONDS, type AiDeps } from './deps.ts';
import { epochSeconds } from './shared.ts';

type SettleDeps = Pick<AiDeps, 'aiJobs' | 'aiSuggestions' | 'clock'>;

/** True when the job is `queued` or `running` (with `all`, whatever its age; otherwise only long after it could be alive). */
export function isLostJob(job: AiJob, nowIso: string, all = false): boolean {
  if (job.status !== 'queued' && job.status !== 'running') return false;
  if (all) return true;
  const since = job.status === 'running' ? (job.startedAt ?? job.createdAt) : job.createdAt;
  return epochSeconds(nowIso) - epochSeconds(since) > LOCK_TTL_SECONDS;
}

/** For a start pass: it never settles a job created after it began, and nothing it began settles anything once its time is over. */
export interface PassGuard {
  readonly notAfter: string;
  readonly stopped: () => boolean;
}

export async function settleLostJob(deps: SettleDeps, job: AiJob, all = false, guard?: PassGuard): Promise<AiJob> {
  const now = deps.clock.now();
  if (!isLostJob(job, now, all)) return job;
  if (guard && (guard.stopped() || Date.parse(job.createdAt) > Date.parse(guard.notAfter))) return job;
  const { inputText: _text, inputLines: _lines, pastContext: _past, ...rest } = job;
  void [_text, _lines, _past];
  const failed: AiJob = { ...rest, status: 'failed', finishedAt: now, errorCode: 'unavailable' };
  try {
    await deps.aiJobs.updateJob(failed, job.status);
    // The job's lock goes with it, so Retry works at once; `releaseLock` frees only a lock this job owns.
    await deps.aiJobs.releaseLock(job.submissionId, job.task, job.domain, job.id).catch(() => undefined);
  } catch (error) {
    if (error instanceof ConflictError) return (await deps.aiJobs.getJob(job.submissionId, job.id)) ?? job;
    throw error;
  }
  // A job that wrote its suggestions and then died is not left failed with live suggestions. If taking them back fails here, the next
  // read of the request's suggestions finds a failed job with live suggestions and tries again (`retractOfFailedJobs`).
  await deps.aiSuggestions.retractJob(job.submissionId, job.id).catch(() => undefined);
  return failed;
}

/** Settles every lost job of one request (one query on that request's partition). Never throws: reading must not fail because of it. Returns the request's jobs as they stand. */
export async function settleLostJobsOf(deps: SettleDeps, submissionId: string, all = false, guard?: PassGuard): Promise<AiJob[]> {
  try {
    const now = deps.clock.now();
    const out: AiJob[] = [];
    for (const job of await deps.aiJobs.listJobs(submissionId)) out.push(isLostJob(job, now, all) ? await settleLostJob(deps, job, all, guard).catch(() => job) : job);
    return out;
  } catch {
    return []; // the read goes on; the next one tries again
  }
}

/**
 * Takes back the live suggestions of any job that is failed (a take-back that failed once is tried again here, on the next read) and
 * returns the ids of those jobs, so the caller can leave their suggestions out of what it shows whatever happens.
 */
export async function retractOfFailedJobs(deps: Pick<AiDeps, 'aiSuggestions'>, jobs: readonly AiJob[], live: readonly { jobId: string }[]): Promise<Set<string>> {
  const failedIds = new Set(jobs.filter((j) => j.status === 'failed').map((j) => j.id));
  const stale = new Set(live.filter((s) => failedIds.has(s.jobId)).map((s) => s.jobId));
  for (const jobId of stale) {
    const submissionId = jobs.find((j) => j.id === jobId)?.submissionId;
    if (submissionId !== undefined) await deps.aiSuggestions.retractJob(submissionId, jobId).catch(() => undefined);
  }
  return stale;
}

export interface SettleEverywhereOptions {
  /** Settle every queued or running job whatever its age (the hosted server at start). */
  all?: boolean;
  /** Stop after this long, so a table that does not answer cannot hold up the start. Default 20 s. */
  timeLimitMs?: number;
}

/**
 * For every request of every published type, once. It reads the requests stage by stage, as the other admin sweeps do, over the stages of
 * EVERY published version of the type (a request may sit in a stage that a later version removed), and looks at each request's own jobs:
 * no scan of the whole table, and nothing on a normal request. Returns how many jobs it settled (so far, when the time ran out).
 */
export async function settleLostJobsEverywhere(
  deps: SettleDeps & Pick<AiDeps, 'definitions' | 'submissionReader'>,
  options: SettleEverywhereOptions = {},
): Promise<number> {
  const all = options.all ?? false;
  let settled = 0;
  let stopped = false;
  const guard: PassGuard = { notAfter: deps.clock.now(), stopped: () => stopped };
  const work = async (): Promise<void> => {
    for (const entry of await deps.definitions.listCatalog()) {
      const stages = new Set<string>();
      for (const version of await deps.definitions.listVersions(entry.id)) {
        const def = await deps.definitions.getPublished(entry.id, version);
        for (const st of def?.workflow.stages ?? []) stages.add(st.id);
      }
      for (const stage of stages) {
        let cursor: string | undefined;
        do {
          if (stopped) return;
          const page = await deps.submissionReader.listByStage(entry.id, stage, { limit: 100, ...(cursor ? { cursor } : {}) });
          for (const item of page.items) {
            if (stopped) return;
            const jobs = await deps.aiJobs.listJobs(item.id);
            if (stopped) return;
            const before = jobs.filter((j) => isLostJob(j, deps.clock.now(), all)).length;
            if (before > 0) {
              await settleLostJobsOf(deps, item.id, all, guard);
              settled += before;
            }
          }
          cursor = page.cursor;
        } while (cursor);
      }
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, options.timeLimitMs ?? 20_000);
  });
  try {
    await Promise.race([work(), limit]);
  } finally {
    stopped = true;
    clearTimeout(timer);
  }
  return settled;
}
