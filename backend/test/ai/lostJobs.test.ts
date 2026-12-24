// S3: a job lost in a restart (a worker that died while `running`, a queue that forgot a `queued` job) must not stay in that state for
// ever, and the request text must leave it. It is settled when somebody asks about it, once the job lock has run out.
import { describe, expect, it } from 'vitest';
import type { SteppedClock } from '../../src/local/seed/steppedClock.ts';
import { aiWorld, NARRATIVE } from './aiHelpers.ts';

const lost = async (status: 'queued' | 'running') => {
  const w = await aiWorld();
  const job = { id: `JOBLOST${status.toUpperCase()}00000000000`.slice(0, 26), submissionId: w.id, task: 'prefill' as const, status, requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), inputText: NARRATIVE, inputLines: [{ label: 'Q', text: NARRATIVE }] };
  await w.rt.deps.aiJobs.createJob(job);
  const poll = () => w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: job.id } });
  return { w, job, poll, stored: () => w.rt.deps.aiJobs.getJob(w.id, job.id) };
};

describe('a job lost in a restart ends as failed and loses the request text (S3)', () => {
  it.each(['queued', 'running'] as const)('%s: still waiting while the lock could be alive, failed and cleared after it', async (status) => {
    const { w, poll, stored } = await lost(status);
    const early = await poll();
    expect(early.body.status).toBe(status);
    expect((await stored())?.inputText).toBeDefined();

    (w.rt.deps.clock as unknown as SteppedClock).jump(1);
    const late = await poll();
    expect(late.status).toBe(200);
    expect(late.body.status).toBe('failed');
    expect(late.body.errorCode).toBe('unavailable');
    const after = await stored();
    expect(after).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
    expect(after).not.toHaveProperty('inputText');
    expect(after).not.toHaveProperty('inputLines');
    expect(JSON.stringify(after)).not.toContain('NARRMARKER');
  });

  it('a finished job is left alone', async () => {
    const { w, job, poll } = await lost('running');
    await w.rt.deps.aiJobs.updateJob({ ...job, status: 'succeeded', finishedAt: w.rt.deps.clock.now() }, 'running');
    (w.rt.deps.clock as unknown as SteppedClock).jump(1);
    expect((await poll()).body.status).toBe('succeeded');
  });
});

// F3 (security re-test of S3): a lost job is settled wherever its request's jobs or suggestions are read, and when a request starts a
// new job; a job's age counts from when it started to run; and a job never ends both failed and with live suggestions.
import type { LlmClient } from '@intake/shared/ports/index';
import { settleLostJobsEverywhere } from '../../src/usecases/ai/lostJob.ts';

const until = async (cond: () => Promise<boolean>): Promise<void> => {
  for (let i = 0; i < 200; i += 1) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timed out waiting');
};
const jump = (w: Awaited<ReturnType<typeof aiWorld>>): void => (w.rt.deps.clock as unknown as SteppedClock).jump(1);
const lostJob = async (w: Awaited<ReturnType<typeof aiWorld>>, id: string) => {
  const job = { id, submissionId: w.id, task: 'prefill' as const, status: 'running' as const, requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), inputText: NARRATIVE };
  await w.rt.deps.aiJobs.createJob(job);
  jump(w);
  return job;
};

describe('lost jobs are settled wherever they are met (F3)', () => {
  it('when the request\'s suggestions are read', async () => {
    const w = await aiWorld();
    const job = await lostJob(w, 'JOBLOSTSUGG0000000000000001');
    expect((await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).status).toBe(200);
    const after = await w.rt.deps.aiJobs.getJob(w.id, job.id);
    expect(after).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
    expect(after).not.toHaveProperty('inputText');
  });

  it('when the same request starts a new job', async () => {
    const w = await aiWorld();
    const job = await lostJob(w, 'JOBLOSTSTART00000000000001');
    const r = await w.call('ai.requestJob', 'sam', { params: { id: w.id }, body: { task: 'prefill', narrative: NARRATIVE } });
    expect(r.status).toBe(202);
    expect(await w.rt.deps.aiJobs.getJob(w.id, job.id)).toMatchObject({ status: 'failed' });
    await w.rt.queue.idle();
  });

  it('for every request when the server starts', async () => {
    const w = await aiWorld();
    const job = await lostJob(w, 'JOBLOSTBOOT000000000000001');
    await settleLostJobsEverywhere(w.rt.deps);
    const after = await w.rt.deps.aiJobs.getJob(w.id, job.id);
    expect(after).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
    expect(after).not.toHaveProperty('inputText');
  });
});

describe('a job\'s age counts from when it started (F3)', () => {
  const held = (w: Awaited<ReturnType<typeof aiWorld>>): { llm: LlmClient; release: () => void } => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    return { release, llm: { generate: async (request) => (await gate, w.fake.generate(request)) } };
  };

  it('a job that waited in the queue for a long time and is now running is not failed while it works', async () => {
    const base = await aiWorld();
    const { llm, release } = held(base);
    const w = await aiWorld(llm);
    const job = { id: 'JOBWAITED000000000000000001', submissionId: w.id, task: 'prefill' as const, status: 'queued' as const, requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), inputText: NARRATIVE };
    await w.rt.deps.aiJobs.createJob(job);
    jump(w);
    await w.rt.deps.aiJobs.acquireLock(w.id, 'prefill', undefined, 600, Math.floor(Date.parse(w.rt.deps.clock.now()) / 1000), job.id);
    const running = import('../../src/usecases/ai/index.ts').then((m) => m.runAiJob(w.rt.deps, { submissionId: w.id, jobId: job.id }));
    await until(async () => (await w.rt.deps.aiJobs.getJob(w.id, job.id))?.status === 'running');
    expect((await w.rt.deps.aiJobs.getJob(w.id, job.id))?.startedAt).toBeDefined();
    const polled = await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: job.id } });
    expect(polled.body.status).toBe('running');
    release();
    await running;
    expect(await w.rt.deps.aiJobs.getJob(w.id, job.id)).toMatchObject({ status: 'succeeded' });
  });

  it('a job that was settled as lost and then finishes leaves no live suggestions', async () => {
    const base = await aiWorld();
    const { llm, release } = held(base);
    const w = await aiWorld(llm);
    const r = await w.call('ai.requestJob', 'sam', { params: { id: w.id }, body: { task: 'prefill', narrative: NARRATIVE } });
    const jobId = r.body.jobId as string;
    await until(async () => (await w.rt.deps.aiJobs.getJob(w.id, jobId))?.status === 'running');
    // The model hangs for longer than any job may; somebody asks, and the job is settled as lost.
    jump(w);
    expect((await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId } })).body.status).toBe('failed');
    release();
    await w.rt.queue.idle();
    expect(await w.rt.deps.aiJobs.getJob(w.id, jobId)).toMatchObject({ status: 'failed' });
    const live = (await w.rt.deps.aiSuggestions.list(w.id)).filter((s) => s.jobId === jobId && s.supersededByJobId === undefined);
    expect(live).toEqual([]);
    expect((await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body.items).toEqual([]);
  });

  it('a job that wrote its suggestions and then died is settled as failed with its suggestions taken back', async () => {
    const w = await aiWorld();
    const job = await lostJob(w, 'JOBDIEDAFTERWRITE0000000001');
    await w.rt.deps.aiSuggestions.putMany([
      { id: `${job.id}-001`, submissionId: w.id, jobId: job.id, task: 'prefill', payload: { questionId: 'basics.title', value: 'T', quote: 'q' }, verified: true },
    ]);
    expect((await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: job.id } })).body.status).toBe('failed');
    const live = (await w.rt.deps.aiSuggestions.list(w.id)).filter((x) => x.jobId === job.id && x.supersededByJobId === undefined);
    expect(live).toEqual([]);
  });

  it('a job whose last step throws after it wrote suggestions ends failed with none of them live', async () => {
    const w = await aiWorld();
    const real = w.rt.deps.aiSuggestions;
    w.rt.deps.aiSuggestions = { ...real, putMany: real.putMany.bind(real), list: real.list.bind(real), decide: real.decide.bind(real), retractJob: real.retractJob.bind(real), supersedePending: async () => { throw new Error('store went away'); } };
    const r = await w.call('ai.requestJob', 'sam', { params: { id: w.id }, body: { task: 'prefill', narrative: NARRATIVE } });
    await w.rt.queue.idle();
    w.rt.deps.aiSuggestions = real;
    expect((await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: r.body.jobId } })).body.status).toBe('failed');
    expect((await real.list(w.id)).filter((x) => x.jobId === r.body.jobId && x.supersededByJobId === undefined)).toEqual([]);
    expect((await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body.items).toEqual([]);
  });
});

// N3 and N4 (second security re-test).
describe('at server start every job that was queued or running is settled, whatever its age (N3)', () => {
  it('a job created a moment ago is settled by the start-up pass, and a finished job is left alone', async () => {
    const w = await aiWorld();
    const fresh = { id: 'JOBFRESH00000000000000000A', submissionId: w.id, task: 'prefill' as const, status: 'running' as const, requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), inputText: NARRATIVE };
    const done = { id: 'JOBDONE000000000000000000B', submissionId: w.id, task: 'prefill' as const, status: 'succeeded' as const, requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), finishedAt: w.rt.deps.clock.now() };
    await w.rt.deps.aiJobs.createJob(fresh);
    await w.rt.deps.aiJobs.createJob(done);
    // The ordinary pass leaves a young job alone: it may be alive.
    expect(await settleLostJobsEverywhere(w.rt.deps)).toBe(0);
    expect((await w.rt.deps.aiJobs.getJob(w.id, fresh.id))?.status).toBe('running');
    // At start of the one hosted server, no job can be alive.
    expect(await settleLostJobsEverywhere(w.rt.deps, { all: true })).toBe(1);
    const after = await w.rt.deps.aiJobs.getJob(w.id, fresh.id);
    expect(after).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
    expect(after).not.toHaveProperty('inputText');
    expect((await w.rt.deps.aiJobs.getJob(w.id, done.id))?.status).toBe('succeeded');
  });

  it('covers a request whose stage is no longer in the published definition', async () => {
    const w = await aiWorld();
    const base = (await w.rt.deps.definitions.getPublished('innovation'))!;
    const TYPE = 'retired';
    await w.rt.deps.definitionStore.putCatalogEntry({ id: TYPE, label: 'Retired', description: 'Test type.', referencePrefix: 'RT', order: 96, publishedVersion: null, version: 1 }, null);
    const withOld = { ...base, typeId: TYPE, workflow: { ...base.workflow, stages: [...base.workflow.stages, { ...base.workflow.stages[0]!, id: 'oldStage' }] } };
    await w.rt.deps.definitionStore.publish(TYPE, withOld as never, null, 'v1', 'system:test');
    await w.rt.deps.definitionStore.publish(TYPE, { ...base, typeId: TYPE } as never, 1, 'v2 without the old stage', 'system:test');
    const { makeAggregate } = await import('../helpers/aggregates.ts');
    const agg = makeAggregate({ typeId: TYPE, stage: 'oldStage' as never, submitter: { oid: 'oid-sam', name: 'Sam Ortiz', email: 'sam@example.test' } });
    await w.rt.deps.submissionWriter.create(agg, []);
    expect((await w.rt.deps.definitions.getPublished(TYPE))?.workflow.stages.some((st) => st.id === 'oldStage')).toBe(false);
    await w.rt.deps.aiJobs.createJob({ id: 'JOBOLDSTAGE0000000000000001', submissionId: agg.id, task: 'prefill', status: 'queued', requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), inputText: NARRATIVE });
    await settleLostJobsEverywhere(w.rt.deps, { all: true });
    expect((await w.rt.deps.aiJobs.getJob(agg.id, 'JOBOLDSTAGE0000000000000001'))?.status).toBe('failed');
  });

  it('gives up after its time limit when the store hangs, so the server can start listening', async () => {
    const w = await aiWorld();
    const hung = { ...w.rt.deps, submissionReader: { ...w.rt.deps.submissionReader, listByStage: () => new Promise<never>(() => undefined) } };
    const started = Date.now();
    await settleLostJobsEverywhere(hung, { all: true, timeLimitMs: 100 });
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('a failed job never keeps live suggestions, even when taking them back failed once (N4)', () => {
  it('the read that settled it hides them, and the next read takes them back', async () => {
    const w = await aiWorld();
    const job = await lostJob(w, 'JOBRETRACTFAIL0000000001');
    const real = w.rt.deps.aiSuggestions;
    await real.putMany([{ id: `${job.id}-001`, submissionId: w.id, jobId: job.id, task: 'prefill', payload: { questionId: 'basics.title', value: 'T', quote: 'q' }, verified: true }]);
    let failures = 2; // the take-back fails when the job is settled and again at once in the same read
    w.rt.deps.aiSuggestions = { ...real, list: real.list.bind(real), putMany: real.putMany.bind(real), decide: real.decide.bind(real), supersedePending: real.supersedePending.bind(real), retractJob: async (sid: string, jid: string) => { if (failures-- > 0) throw new Error('store hiccup'); return real.retractJob(sid, jid); } };
    const first = await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } });
    expect(first.status).toBe(200);
    expect(first.body.items).toEqual([]);
    expect((await w.rt.deps.aiJobs.getJob(w.id, job.id))?.status).toBe('failed');
    expect((await real.list(w.id)).filter((x) => x.supersededByJobId === undefined)).toHaveLength(1); // the take-back failed
    const second = await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } });
    expect(second.body.items).toEqual([]);
    expect((await real.list(w.id)).filter((x) => x.supersededByJobId === undefined)).toEqual([]); // the next read took them back
  });
});

// Round 4 (P1, P3).
describe('settling a job gives up its lock, only if the lock is its own (P1)', () => {
  const nowSec = (w: Awaited<ReturnType<typeof aiWorld>>) => Math.floor(Date.parse(w.rt.deps.clock.now()) / 1000);

  it('after a restart the settled job no longer blocks a new request (Retry works at once)', async () => {
    const w = await aiWorld();
    const job = { id: 'JOBLOCKHELD00000000000001A', submissionId: w.id, task: 'prefill' as const, status: 'running' as const, requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), inputText: NARRATIVE };
    await w.rt.deps.aiJobs.createJob(job);
    await w.rt.deps.aiJobs.acquireLock(w.id, 'prefill', undefined, 600, nowSec(w), job.id);
    expect((await w.call('ai.requestJob', 'sam', { params: { id: w.id }, body: { task: 'prefill', narrative: NARRATIVE } })).status).toBe(409);
    await settleLostJobsEverywhere(w.rt.deps, { all: true });
    expect(await w.rt.deps.aiJobs.lockOwner(w.id, 'prefill', undefined, nowSec(w))).toBeNull();
    expect((await w.call('ai.requestJob', 'sam', { params: { id: w.id }, body: { task: 'prefill', narrative: NARRATIVE } })).status).toBe(202);
    await w.rt.queue.idle();
  });

  it('a lock that belongs to another job stays', async () => {
    const w = await aiWorld();
    const job = await lostJob(w, 'JOBLOCKOTHER00000000000001');
    await w.rt.deps.aiJobs.acquireLock(w.id, 'prefill', undefined, 600, nowSec(w), 'ANOTHERJOB');
    await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: job.id } });
    expect(await w.rt.deps.aiJobs.lockOwner(w.id, 'prefill', undefined, nowSec(w))).toBe('ANOTHERJOB');
  });
});

describe('the start pass stops for good when its time is over (P3)', () => {
  it('a job that started after the pass began is not settled by it, even when the pass wakes up late', async () => {
    const w = await aiWorld();
    const old = { id: 'JOBOLDBEFORE00000000000001', submissionId: w.id, task: 'prefill' as const, status: 'running' as const, requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), inputText: NARRATIVE };
    await w.rt.deps.aiJobs.createJob(old);
    let wake: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      wake = r;
    });
    const real = w.rt.deps.aiJobs;
    const slow = { ...w.rt.deps, aiJobs: { ...real, getJob: real.getJob.bind(real), createJob: real.createJob.bind(real), updateJob: real.updateJob.bind(real), acquireLock: real.acquireLock.bind(real), releaseLock: real.releaseLock.bind(real), lockOwner: real.lockOwner.bind(real), listJobs: async (sid: string) => { await gate; return real.listJobs(sid); } } };
    const pass = settleLostJobsEverywhere(slow, { all: true, timeLimitMs: 80 });
    await pass; // returns at its time limit while the store is still hanging
    // A new job starts now, then the store wakes up and the late pass resumes.
    (w.rt.deps.clock as unknown as SteppedClock).jump(0.001);
    const fresh = { id: 'JOBNEWAFTER000000000000001B', submissionId: w.id, task: 'prefill' as const, status: 'running' as const, requestedBy: 'oid-sam', createdAt: w.rt.deps.clock.now(), inputText: NARRATIVE };
    await real.createJob(fresh);
    wake();
    await new Promise((r) => setTimeout(r, 100));
    expect((await real.getJob(w.id, fresh.id))?.status).toBe('running');
  });
});
