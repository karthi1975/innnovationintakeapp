import { describe, expect, it } from 'vitest';
import { ROUND1_COMPLETE } from '../helpers/api.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import { ok } from '../workspace/world.ts';
import { runAiJob } from '../../src/usecases/ai/index.ts';
import { FailingLlmClient } from '../fakes/llm/FakeLlmClient.ts';
import { ID_OF, NARRATIVE, NARRATIVE_MARKER, NARRATIVE_WITH_AI, Q, aiWorld, goodResponse, modelAnswer, narrativeOf } from './aiHelpers.ts';

const request = (w: Awaited<ReturnType<typeof aiWorld>>, who = 'sam', body: Record<string, unknown> = { task: 'prefill', narrative: NARRATIVE }) =>
  w.call('ai.requestJob', who, { params: { id: w.id }, body });

describe('requesting a prefill job', () => {
  it('answers 202 with a job id before the model is called, then the job runs in the background', async () => {
    const w = await aiWorld();
    const r = await request(w);
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ status: 'queued' });
    expect(typeof r.body.jobId).toBe('string');
    expect(w.fake.requests).toHaveLength(0);
    const queued = await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: r.body.jobId } });
    expect(queued.body).toMatchObject({ id: r.body.jobId, task: 'prefill', status: 'queued' });
    await w.rt.queue.idle();
    expect(w.fake.requests).toHaveLength(1);
    const done = await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: r.body.jobId } });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ status: 'succeeded', suggestionCount: 4, dropped: 0 });
    expect(done.body.errorCode).toBeUndefined();
  });

  it('sends the narrative and the round 1 questions (not the narrative question) with the configured mode', async () => {
    const w = await aiWorld();
    await request(w);
    await w.rt.queue.idle();
    const req = w.fake.requests[0]!;
    expect(req.task).toBe('prefill');
    expect(req.promptVersion).toBe('prefill@2');
    expect(req.mode).toBe('json_schema');
    expect(narrativeOf(req)).toBe(NARRATIVE);
    const prompt = req.messages.map((m) => m.content).join('\n');
    expect(prompt).toContain('What is a short title for your idea?');
    expect(prompt).not.toContain('basics.ideaNarrative');
    expect(Object.keys((req.jsonSchema['properties'] as object))).toEqual(Object.keys(ID_OF));
    // The pinned definition decides the questions, so the id of the question is never needed by the model.
    expect(prompt).toContain('omit');
  });

  it('uses json_object when the deployment is configured for it, with the shape described in the prompt', async () => {
    const w = await aiWorld();
    const { buildTestDeps } = await import('../helpers/deps.ts');
    const { PEOPLE, apiFor } = await import('../helpers/api.ts');
    const rt = await buildTestDeps({ people: PEOPLE, llm: w.fake, aiResponseFormat: 'json_object' });
    const call = apiFor(rt.deps);
    const id = (await call('submissions.create', 'sam', { body: { typeId: 'innovation' } })).body.view.id as string;
    await call('ai.requestJob', 'sam', { params: { id }, body: { task: 'prefill', narrative: NARRATIVE } });
    await rt.queue.idle();
    const req = w.fake.requests[0]!;
    expect(req.mode).toBe('json_object');
    expect(req.messages.map((m) => m.content).join('\n')).toMatch(/JSON/);
    expect(req.messages.map((m) => m.content).join('\n')).toContain('"q1"');
  });

  it('stores one pending suggestion per answered question, with the proposed value in answer shape and its quote', async () => {
    const w = await aiWorld();
    const r = await request(w);
    await w.rt.queue.idle();
    const list = await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } });
    expect(list.status).toBe(200);
    const byQ = Object.fromEntries(list.body.items.map((s: { questionId: string }) => [s.questionId, s]));
    expect(Object.keys(byQ).sort()).toEqual(['basics.beneficiaries', 'basics.title', 'basics.usesAI', 'strat.sponsor']);
    expect(byQ['basics.title']).toMatchObject({ jobId: r.body.jobId, task: 'prefill', status: 'pending', proposedValue: 'Automated discharge reminders', quote: 'automated text reminders the day before the visit' });
    expect(byQ['basics.usesAI'].proposedValue).toBe(false);
    expect(byQ['strat.sponsor'].proposedValue).toEqual({ displayName: 'Pat Example', manual: true });
    expect(byQ['strat.problem']).toBeUndefined();
  });

  it('records job metadata (no text) and one aiJob log event; drops the narrative from the job item', async () => {
    const w = await aiWorld();
    const r = await request(w);
    await w.rt.queue.idle();
    const job = await w.rt.deps.aiJobs.getJob(w.id, r.body.jobId);
    expect(job).toMatchObject({ status: 'succeeded', model: 'fake-model', promptVersion: 'prefill@2', tokensIn: 111, tokensOut: 22, dropped: 0, latencyMs: 5, requestedBy: expect.any(String) });
    expect(job?.inputText).toBeUndefined();
    const events = w.rt.logger.events.filter((e) => e.event.kind === 'aiJob');
    expect(events).toHaveLength(1);
    expect(events[0]?.event).toMatchObject({ kind: 'aiJob', task: 'prefill', outcome: 'succeeded', model: 'fake-model', tokensIn: 111, tokensOut: 22, dropped: 0 });
  });

  it('a successful job writes one staff-only `ai.generated` history event (metadata only) WITHOUT bumping the request version, so autosave never conflicts (M3)', async () => {
    const w = await aiWorld();
    const before = (await w.rt.deps.submissionReader.load(w.id))!.version;
    const r = await request(w);
    await w.rt.queue.idle();
    expect((await w.rt.deps.submissionReader.load(w.id))!.version).toBe(before);
    const staff = (await w.rt.deps.submissionReader.history(w.id, { staff: true })).items.filter((e) => e.action === 'ai.generated');
    expect(staff).toHaveLength(1);
    expect(staff[0]).toMatchObject({ visibility: 'staff', detail: { task: 'prefill', model: 'fake-model', promptVersion: 'prefill@2', tokensIn: 111, tokensOut: 22, jobId: r.body.jobId, requestedBy: 'oid-sam' } });
    expect(JSON.stringify(staff[0])).not.toContain(NARRATIVE_MARKER);
    expect((await w.rt.deps.submissionReader.history(w.id, { staff: false })).items.some((e) => e.action === 'ai.generated')).toBe(false);
    // The version the person was editing at still saves.
    const save = await w.call('submissions.saveAnswers', 'sam', { params: { id: w.id }, body: { viewId: 'round1', answers: { 'basics.title': 'Typed meanwhile' }, expectedVersion: before } });
    expect(save.status).toBe(200);
  });

  it('a failed job writes no `ai.generated` event', async () => {
    const w = await aiWorld(new FailingLlmClient('timeout'));
    await request(w);
    await w.rt.queue.idle();
    expect((await w.rt.deps.submissionReader.history(w.id, { staff: true })).items.some((e) => e.action === 'ai.generated')).toBe(false);
  });

  it('two deliveries of one queued message run the model once; a late repeat after the job finished changes nothing (M4)', async () => {
    const w = await aiWorld();
    const now = w.rt.deps.clock.now();
    const job = { id: 'JOBDUP0000000000000000001', submissionId: w.id, task: 'prefill' as const, status: 'queued' as const, requestedBy: 'oid-sam', createdAt: now, inputText: NARRATIVE };
    await w.rt.deps.aiJobs.createJob(job);
    await w.rt.deps.aiJobs.acquireLock(w.id, 'prefill', undefined, 600, 0, job.id);
    const message = { submissionId: w.id, jobId: job.id };
    await Promise.all([runAiJob(w.rt.deps, message), runAiJob(w.rt.deps, message)]);
    expect(w.fake.requests).toHaveLength(1);
    const done = await w.rt.deps.aiJobs.getJob(w.id, job.id);
    expect(done?.status).toBe('succeeded');
    await runAiJob(w.rt.deps, message);
    expect(w.fake.requests).toHaveLength(1);
    expect((await w.rt.deps.submissionReader.history(w.id, { staff: true })).items.filter((e) => e.action === 'ai.generated')).toHaveLength(1);
  });

  it('a worker finishing after its lock expired and another job took it does not free that job\'s lock (M4)', async () => {
    const w = await aiWorld();
    const now = w.rt.deps.clock.now();
    const old = { id: 'JOBOLD0000000000000000001', submissionId: w.id, task: 'prefill' as const, status: 'queued' as const, requestedBy: 'oid-sam', createdAt: now, inputText: NARRATIVE };
    await w.rt.deps.aiJobs.createJob(old);
    // The old job's lock expired long ago; a newer job holds it now.
    expect(await w.rt.deps.aiJobs.acquireLock(w.id, 'prefill', undefined, 600, 5_000_000_000, 'JOBNEW')).toBe(true);
    await runAiJob(w.rt.deps, { submissionId: w.id, jobId: old.id });
    expect((await w.rt.deps.aiJobs.getJob(w.id, old.id))?.status).toBe('succeeded');
    expect(await w.rt.deps.aiJobs.acquireLock(w.id, 'prefill', undefined, 600, 5_000_000_001, 'JOBX')).toBe(false);
  });

  it('a job that was queued while the request was with the submitter and lands after it moved on writes no suggestions and never calls the model (QA L5)', async () => {
    const w = await aiWorld();
    const now = w.rt.deps.clock.now();
    const job = { id: 'JOBLATE000000000000000001', submissionId: w.id, task: 'prefill' as const, status: 'queued' as const, requestedBy: 'oid-sam', createdAt: now, inputText: NARRATIVE };
    await w.rt.deps.aiJobs.createJob(job);
    await w.rt.deps.aiJobs.acquireLock(w.id, 'prefill', undefined, 600, 0, job.id);
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id: w.id }, body: { viewId: 'round1', answers: ROUND1_COMPLETE, expectedVersion: 1 } }));
    ok(await w.call('submissions.transition', 'sam', { params: { id: w.id }, body: { transitionId: 'submit', expectedVersion: 2 } }));
    await runAiJob(w.rt.deps, { submissionId: w.id, jobId: job.id });
    expect(w.fake.requests).toHaveLength(0);
    expect(await w.rt.deps.aiJobs.getJob(w.id, job.id)).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
    expect(await w.rt.deps.aiSuggestions.list(w.id)).toEqual([]);
  });

  it('drops a value of the wrong shape or an unknown option, and a quote that is not in the narrative; omitted questions get nothing', async () => {
    const w = await aiWorld(undefined, {
      respond: () =>
        modelAnswer({
          [Q.title]: { value: 'Reminders', quote: 'automated text reminders' }, // kept
          [Q.usesAI]: { value: 'maybe', quote: 'We do not expect to use AI' }, // wrong shape
          [Q.involvesPHI]: { value: false, quote: 'the patient records are encrypted' }, // quote not in narrative
          [Q.beneficiaries]: { value: 'x'.repeat(30000), quote: 'discharged patients' }, // too long for the field
          [Q.problem]: { value: 'Calls take too long', quote: '' }, // no quote
        }),
    });
    const r = await request(w);
    await w.rt.queue.idle();
    const job = await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: r.body.jobId } });
    expect(job.body).toMatchObject({ status: 'succeeded', suggestionCount: 1, dropped: 4 });
    const list = await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } });
    expect(list.body.items.map((s: { questionId: string }) => s.questionId)).toEqual(['basics.title']);
  });

  it('fails with invalid_output when the model returns something that is not the expected object', async () => {
    const w = await aiWorld(undefined, { respond: () => ['nope'] });
    const r = await request(w);
    await w.rt.queue.idle();
    const job = await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: r.body.jobId } });
    expect(job.body).toMatchObject({ status: 'failed', errorCode: 'invalid_output' });
  });

  it.each(['not_configured', 'timeout', 'rate_limited', 'unavailable', 'invalid_output'] as const)(
    'a model failure (%s) ends the job failed with a plain cause, writes nothing, and releases the lock so Retry works',
    async (code) => {
      const failing = new FailingLlmClient(code);
      const w = await aiWorld(failing);
      const before = await w.rt.deps.submissionReader.load(w.id);
      const r = await request(w);
      await w.rt.queue.idle();
      const job = await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: r.body.jobId } });
      expect(job.body).toMatchObject({ status: 'failed', errorCode: code });
      expect(typeof job.body.cause).toBe('string');
      expect(job.body.cause.length).toBeGreaterThan(10);
      expect(job.body.suggestionCount).toBeUndefined();
      expect((await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body.items).toEqual([]);
      // Nothing was written to the request.
      expect(await w.rt.deps.submissionReader.load(w.id)).toEqual(before);
      // Retry: the lock is free, so a new request is accepted.
      expect((await request(w)).status).toBe(202);
      await w.rt.queue.idle();
      expect(failing.calls).toBe(2);
    },
  );

  it('logs a failed job with its code and no text', async () => {
    const w = await aiWorld(new FailingLlmClient('timeout'));
    await request(w);
    await w.rt.queue.idle();
    const ev = w.rt.logger.events.find((e) => e.event.kind === 'aiJob');
    expect(ev?.event).toMatchObject({ kind: 'aiJob', task: 'prefill', outcome: 'failed', errorCode: 'timeout' });
    expect(JSON.stringify(w.rt.logger.events)).not.toContain(NARRATIVE_MARKER);
  });

  it('409 JOB_ALREADY_RUNNING while one is in flight; fine again once it ends', async () => {
    const w = await aiWorld();
    let release!: () => void;
    w.fake.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    expect((await request(w)).status).toBe(202);
    await new Promise((r) => setTimeout(r, 10));
    const second = await request(w);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('JOB_ALREADY_RUNNING');
    release();
    await w.rt.queue.idle();
    expect((await request(w)).status).toBe(202);
    await w.rt.queue.idle();
  });

  it('uses the saved narrative answer when none is sent; 400 when there is no text at all or too much', async () => {
    const w = await aiWorld();
    const none = await request(w, 'sam', { task: 'prefill' });
    expect(none.status).toBe(400);
    expect(none.body.error.fieldErrors).toHaveProperty('narrative');
    expect((await request(w, 'sam', { task: 'prefill', narrative: '   ' })).status).toBe(400);
    expect((await request(w, 'sam', { task: 'prefill', narrative: 'x'.repeat(20001) })).status).toBe(400);
    expect((await request(w, 'sam', { task: 'nonsense' })).status).toBe(400);
    expect(w.fake.requests).toHaveLength(0);
    await w.call('submissions.saveAnswers', 'sam', { params: { id: w.id }, body: { viewId: 'round1', answers: { 'basics.ideaNarrative': NARRATIVE }, expectedVersion: 1 } });
    expect((await request(w, 'sam', { task: 'prefill' })).status).toBe(202);
    await w.rt.queue.idle();
    expect(narrativeOf(w.fake.requests[0]!)).toBe(NARRATIVE);
  });

  it('401 without a person; 403 for anyone but the owner (another submitter, BA, admin, reviewer); 404 for an unknown request', async () => {
    const w = await aiWorld();
    expect((await w.call('ai.requestJob', undefined, { params: { id: w.id }, body: { task: 'prefill', narrative: NARRATIVE } })).status).toBe(401);
    for (const who of ['jamie', 'bea', 'ada', 'dana']) expect((await request(w, who)).status, who).toBe(403);
    expect((await w.call('ai.requestJob', 'sam', { params: { id: 'NOPE' }, body: { task: 'prefill', narrative: 'x' } })).status).toBe(404);
    expect(w.fake.requests).toHaveLength(0);
  });

  it('409 WRONG_STAGE once the request is no longer with the submitter; allowed again while more information is requested', async () => {
    const w = await aiWorld();
    const sub = await w.rt.deps.submissionReader.load(w.id);
    const submitted = makeAggregate({ ...sub!, id: 'SUBMITTED000000000000000001', stage: 'triage', previousStage: 'draft', reference: 'INN-2026-0001' });
    await w.rt.deps.submissionWriter.create(submitted, []);
    const r = await w.call('ai.requestJob', 'sam', { params: { id: submitted.id }, body: { task: 'prefill', narrative: 'x' } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('WRONG_STAGE');
    const more = makeAggregate({ ...sub!, id: 'MOREINFO0000000000000000001', stage: 'moreInfo', previousStage: 'triage', reference: 'INN-2026-0002' });
    await w.rt.deps.submissionWriter.create(more, []);
    expect((await w.call('ai.requestJob', 'sam', { params: { id: more.id }, body: { task: 'prefill', narrative: NARRATIVE } })).status).toBe(202);
    await w.rt.queue.idle();
  });

  it('other kinds of AI help are not part of this slice: a submitter is 403, staff get 409 REQUIREMENT_UNMET after the policy check', async () => {
    const w = await aiWorld();
    expect((await w.call('ai.requestJob', 'sam', { params: { id: w.id }, body: { task: 'committeeSummary' } })).status).toBe(403);
    const staff = await w.call('ai.requestJob', 'bea', { params: { id: w.id }, body: { task: 'routingFacts' } });
    expect(staff.status).toBe(409);
    expect(staff.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(w.fake.requests).toHaveLength(0);
  });
});

describe('reading a job and its suggestions', () => {
  it('only the owner (and staff who may read the request) can poll; an unknown or foreign job is 404', async () => {
    const w = await aiWorld();
    const r = await request(w);
    await w.rt.queue.idle();
    const path = { params: { id: w.id, jobId: r.body.jobId } };
    expect((await w.call('ai.getJob', undefined as unknown as string, path)).status).toBe(401);
    expect((await w.call('ai.getJob', 'jamie', path)).status).toBe(403);
    expect((await w.call('ai.getJob', 'bea', path)).status).toBe(200);
    expect((await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: 'NOPE' } })).status).toBe(404);
    expect((await w.call('ai.listSuggestions', 'jamie', { params: { id: w.id } })).status).toBe(403);
    expect((await w.call('ai.listSuggestions', undefined as unknown as string, { params: { id: w.id } })).status).toBe(401);
    expect((await w.call('ai.listSuggestions', 'bea', { params: { id: w.id } })).status).toBe(200);
  });
});

describe('deciding a suggestion', () => {
  async function withSuggestions() {
    const w = await aiWorld();
    await request(w);
    await w.rt.queue.idle();
    const list = (await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body.items as { id: string; questionId: string }[];
    const sid = (q: string): string => list.find((s) => s.questionId === q)!.id;
    const decide = (who: string, q: string, body: Record<string, unknown>) => w.call('ai.decideSuggestion', who, { params: { id: w.id, sid: sid(q) }, body });
    return { w, sid, decide };
  }

  it('accept writes the answer through the save path, marks its source as AI, returns the new version, and records who and when', async () => {
    const { w, sid, decide } = await withSuggestions();
    const r = await decide('sam', 'basics.title', { decision: 'accept', expectedVersion: 1 });
    expect(r.status).toBe(200);
    expect(r.body.version).toBe(2);
    expect(r.body.suggestion).toMatchObject({ id: sid('basics.title'), status: 'accepted', proposedValue: 'Automated discharge reminders' });
    const agg = await w.rt.deps.submissionReader.load(w.id);
    expect(agg?.answers['basics.title']).toBe('Automated discharge reminders');
    expect(agg?.title).toBe('Automated discharge reminders');
    expect((agg?.extra['answerMeta'] as Record<string, { source?: string }>)['basics.title']?.source).toBe('ai');
    expect(agg?.version).toBe(2);
    const stored = (await w.rt.deps.aiSuggestions.list(w.id)).find((s) => s.id === sid('basics.title'));
    expect(stored?.decision).toMatchObject({ by: expect.any(String), at: expect.any(String), accepted: true, outcome: 'accepted' });
    const events = await w.rt.deps.submissionReader.history(w.id, { staff: true });
    const saved = events.items.find((e) => e.action === 'answersSaved' && e.detail?.['ai'] !== undefined);
    expect(saved?.detail?.['ai']).toMatchObject({ task: 'prefill', decision: 'accepted', suggestionId: sid('basics.title') });
    expect(JSON.stringify(saved)).not.toContain(NARRATIVE_MARKER);
  });

  it('edit saves the person\'s own value (validated) and records it; a bad value is 400 and leaves the suggestion pending', async () => {
    const { w, sid, decide } = await withSuggestions();
    const bad = await decide('sam', 'basics.title', { decision: 'edit', editedValue: 42, expectedVersion: 1 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.fieldErrors).toHaveProperty(['basics.title']);
    expect((await decide('sam', 'basics.title', { decision: 'edit', expectedVersion: 1 })).status).toBe(400);
    const ok = await decide('sam', 'basics.title', { decision: 'edit', editedValue: 'My own title', expectedVersion: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body.suggestion).toMatchObject({ status: 'edited', editedValue: 'My own title' });
    const agg = await w.rt.deps.submissionReader.load(w.id);
    expect(agg?.answers['basics.title']).toBe('My own title');
    expect((agg?.extra['answerMeta'] as Record<string, { source?: string }>)['basics.title']?.source).toBe('ai');
    expect((await w.rt.deps.aiSuggestions.list(w.id)).find((s) => s.id === sid('basics.title'))?.decision?.outcome).toBe('edited');
  });

  it('reject writes nothing to the request, keeps its version, and records who and when', async () => {
    const { w, sid, decide } = await withSuggestions();
    const before = await w.rt.deps.submissionReader.load(w.id);
    const r = await decide('sam', 'basics.title', { decision: 'reject' });
    expect(r.status).toBe(200);
    expect(r.body.version).toBe(1);
    expect(r.body.suggestion.status).toBe('rejected');
    expect(await w.rt.deps.submissionReader.load(w.id)).toEqual(before);
    expect((await w.rt.deps.aiSuggestions.list(w.id)).find((s) => s.id === sid('basics.title'))?.decision).toMatchObject({ accepted: false, outcome: 'rejected', by: expect.any(String) });
  });

  it('409 CONFLICT with currentVersion on a stale version, and the suggestion stays pending', async () => {
    const { w, sid, decide } = await withSuggestions();
    await w.call('submissions.saveAnswers', 'sam', { params: { id: w.id }, body: { viewId: 'round1', answers: { 'basics.involvesPHI': false }, expectedVersion: 1 } });
    const r = await decide('sam', 'basics.title', { decision: 'accept', expectedVersion: 1 });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: 2 });
    expect((await w.rt.deps.aiSuggestions.list(w.id)).find((s) => s.id === sid('basics.title'))?.decision).toBeUndefined();
    expect((await decide('sam', 'basics.title', { decision: 'accept', expectedVersion: 2 })).status).toBe(200);
  });

  it('409 WOULD_OVERWRITE over an answer the person typed, unless replaceExisting is sent; the same value is not an overwrite', async () => {
    const { w, decide } = await withSuggestions();
    await w.call('submissions.saveAnswers', 'sam', { params: { id: w.id }, body: { viewId: 'round1', answers: { 'basics.title': 'Typed title', 'basics.usesAI': false }, expectedVersion: 1 } });
    const r = await decide('sam', 'basics.title', { decision: 'accept', expectedVersion: 2 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('WOULD_OVERWRITE');
    expect((await w.rt.deps.submissionReader.load(w.id))?.answers['basics.title']).toBe('Typed title');
    const same = await decide('sam', 'basics.usesAI', { decision: 'accept', expectedVersion: 2 });
    expect(same.status).toBe(200);
    expect(same.body.version).toBe(2);
    const yes = await decide('sam', 'basics.title', { decision: 'accept', expectedVersion: 2, replaceExisting: true });
    expect(yes.status).toBe(200);
    expect((await w.rt.deps.submissionReader.load(w.id))?.answers['basics.title']).toBe('Automated discharge reminders');
  });

  it('400 when accept or edit carries no expectedVersion', async () => {
    const { decide } = await withSuggestions();
    expect((await decide('sam', 'basics.title', { decision: 'accept' })).status).toBe(400);
  });

  it('a suggestion is decided once', async () => {
    const { decide } = await withSuggestions();
    expect((await decide('sam', 'basics.title', { decision: 'reject' })).status).toBe(200);
    const again = await decide('sam', 'basics.title', { decision: 'accept', expectedVersion: 1 });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('CONFLICT');
  });

  it('only the owner decides a prefill: 401, 403 for another submitter, the BA, an admin; 404 for an unknown suggestion', async () => {
    const { w, sid, decide } = await withSuggestions();
    const path = { params: { id: w.id, sid: sid('basics.title') }, body: { decision: 'reject' } };
    expect((await w.call('ai.decideSuggestion', undefined as unknown as string, path)).status).toBe(401);
    for (const who of ['jamie', 'bea', 'ada', 'dana']) expect((await decide(who, 'basics.title', { decision: 'reject' })).status, who).toBe(403);
    expect((await w.call('ai.decideSuggestion', 'sam', { params: { id: w.id, sid: 'NOPE-001' }, body: { decision: 'reject' } })).status).toBe(404);
  });

  it('a person suggestion is saved as a typed name, never as a directory id', async () => {
    const { w, decide } = await withSuggestions();
    expect((await decide('sam', 'strat.sponsor', { decision: 'accept', expectedVersion: 1 })).status).toBe(200);
    expect((await w.rt.deps.submissionReader.load(w.id))?.answers['strat.sponsor']).toEqual({ displayName: 'Pat Example', manual: true });
  });

  it('a person clearing an AI-filled answer ends its AI mark', async () => {
    const { w, decide } = await withSuggestions();
    await decide('sam', 'basics.title', { decision: 'accept', expectedVersion: 1 });
    await w.call('submissions.saveAnswers', 'sam', { params: { id: w.id }, body: { viewId: 'round1', answers: { 'basics.title': null }, expectedVersion: 2 } });
    const meta = (await w.rt.deps.submissionReader.load(w.id))?.extra['answerMeta'] as Record<string, { source?: string }> | undefined;
    expect(meta?.['basics.title']).toBeUndefined();
  });
});

describe('provenance survives a reload (D-53/D-54)', () => {
  async function accepted() {
    const w = await aiWorld();
    await request(w);
    await w.rt.queue.idle();
    const list = (await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body.items as { id: string; questionId: string }[];
    const sid = (q: string): string => list.find((s) => s.questionId === q)!.id;
    const decide = (q: string, body: Record<string, unknown>) => w.call('ai.decideSuggestion', 'sam', { params: { id: w.id, sid: sid(q) }, body });
    const mine = async () => (await w.call('submissions.get', 'sam', { params: { id: w.id } })).body.view.answers as Record<string, { value: unknown; provenance?: string }>;
    const staff = async () => (await w.call('submissions.get', 'bea', { params: { id: w.id } })).body as { provenance?: Record<string, string>; submission: { answerMeta?: Record<string, { source?: string; aiDecision?: string }> } };
    return { w, decide, mine, staff };
  }

  it('an accepted suggestion reads "Suggested by AI, accepted by you" for the owner and the third person for staff, on every read', async () => {
    const { decide, mine, staff } = await accepted();
    await decide('basics.title', { decision: 'accept', expectedVersion: 1 });
    for (let reload = 0; reload < 2; reload += 1) {
      expect((await mine())['basics.title']).toMatchObject({ value: 'Automated discharge reminders', provenance: 'Suggested by AI, accepted by you' });
      const s = await staff();
      expect(s.provenance).toEqual({ 'basics.title': 'Suggested by AI, accepted by the submitter' });
      expect(s.submission.answerMeta?.['basics.title']).toMatchObject({ source: 'ai', aiDecision: 'accepted' });
    }
  });

  it('an edited suggestion reads "edited by you" / "edited by the submitter"', async () => {
    const { decide, mine, staff } = await accepted();
    await decide('basics.title', { decision: 'edit', editedValue: 'My own title', expectedVersion: 1 });
    expect((await mine())['basics.title']).toMatchObject({ value: 'My own title', provenance: 'Suggested by AI, edited by you' });
    expect((await staff()).provenance).toEqual({ 'basics.title': 'Suggested by AI, edited by the submitter' });
  });

  it('the owner changing an accepted answer by hand makes it "edited"; others never get a label', async () => {
    const { w, decide, mine, staff } = await accepted();
    await decide('basics.title', { decision: 'accept', expectedVersion: 1 });
    await decide('basics.beneficiaries', { decision: 'accept', expectedVersion: 2 });
    await w.call('submissions.saveAnswers', 'sam', { params: { id: w.id }, body: { viewId: 'round1', answers: { 'basics.title': 'Changed by hand' }, expectedVersion: 3 } });
    const answers = await mine();
    expect(answers['basics.title']).toMatchObject({ value: 'Changed by hand', provenance: 'Suggested by AI, edited by you' });
    expect(answers['basics.beneficiaries']).toMatchObject({ provenance: 'Suggested by AI, accepted by you' });
    expect(answers['basics.description']).toBeUndefined();
    expect((await staff()).provenance).toEqual({ 'basics.title': 'Suggested by AI, edited by the submitter', 'basics.beneficiaries': 'Suggested by AI, accepted by the submitter' });
  });

  it('a record written before the outcome was kept (source "ai" alone) reads as accepted', async () => {
    const { w, mine } = await accepted();
    const agg = (await w.rt.deps.submissionReader.load(w.id))!;
    await w.rt.deps.submissionWriter.commit({ ...agg, answers: { ...agg.answers, 'basics.title': 'Old' }, extra: { ...agg.extra, answerMeta: { 'basics.title': { source: 'ai' } } } }, agg.version, []);
    expect((await mine())['basics.title']).toMatchObject({ provenance: 'Suggested by AI, accepted by you' });
  });

  it('a change by staff to an AI-sourced answer ends the AI mark: it is no longer the submitter\'s accepted text', async () => {
    const { w, decide, mine, staff } = await accepted();
    await decide('basics.title', { decision: 'accept', expectedVersion: 1 });
    const agg = (await w.rt.deps.submissionReader.load(w.id))!;
    await w.rt.deps.submissionWriter.commit({ ...agg, stage: 'triage' }, agg.version, []);
    const r = await w.call('submissions.saveAnswers', 'ada', { params: { id: w.id }, body: { viewId: 'round1', answers: { 'basics.title': 'Corrected by an admin' }, reason: 'Typo', commit: true, expectedVersion: agg.version + 1 } });
    expect(r.status).toBe(200);
    expect((await mine())['basics.title']).toMatchObject({ value: 'Corrected by an admin' });
    expect((await mine())['basics.title']?.provenance).toBeUndefined();
    expect((await staff()).provenance ?? {}).not.toHaveProperty('basics.title');
    expect((await staff()).submission.answerMeta?.['basics.title']?.source).toBeUndefined();
  });
});

describe('follow-up questions (D-54)', () => {
  const ask = async (respond: () => unknown, saved: Record<string, unknown> = {}) => {
    const w = await aiWorld(undefined, { respond });
    if (Object.keys(saved).length > 0) {
      const r = await w.call('submissions.saveAnswers', 'sam', { params: { id: w.id }, body: { viewId: 'round1', answers: saved, expectedVersion: 1 } });
      expect(r.status).toBe(200);
    }
    const job = await request(w, 'sam', { task: 'prefill', narrative: NARRATIVE_WITH_AI });
    await w.rt.queue.idle();
    const done = await w.call('ai.getJob', 'sam', { params: { id: w.id, jobId: job.body.jobId } });
    const list = await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } });
    return { w, done: done.body, suggested: Object.fromEntries((list.body.items as { questionId: string; proposedValue: unknown }[]).map((s) => [s.questionId, s.proposedValue])) };
  };
  const aiText = { value: 'Pick the best reminder time for each patient', quote: 'We would use AI to pick the best reminder time for each patient.' };
  const phiText = { value: 'Appointment dates and clinic names; only the clinic schedulers see them', quote: 'only the clinic schedulers would see them' };

  it('asks the model about the follow-ups too, saying each one depends on an earlier answer', async () => {
    const w = await aiWorld();
    await request(w, 'sam', { task: 'prefill', narrative: NARRATIVE_WITH_AI });
    await w.rt.queue.idle();
    const prompt = w.fake.requests[0]!.messages.map((m) => m.content).join('\n');
    expect(prompt).toContain('What would the AI do in this idea?');
    expect(prompt).toContain('What patient information would it use, and who would see it?');
    expect(prompt).toMatch(/q7 .*only when: AI is expected/);
    expect(prompt).toMatch(/q9 .*only when: Patient information is involved/);
    expect(prompt).not.toMatch(/q6 .*only when/);
  });

  it('keeps a follow-up suggestion when the same job suggests Yes for its parent', async () => {
    const { done, suggested } = await ask(() => modelAnswer({ [Q.usesAI]: { value: true, quote: 'We would use AI to pick the best reminder time for each patient.' }, [Q.aiPurpose]: aiText }));
    expect(suggested).toMatchObject({ 'basics.usesAI': true, 'basics.aiPurpose': aiText.value });
    expect(done).toMatchObject({ status: 'succeeded', suggestionCount: 2, dropped: 0 });
  });

  it('keeps a follow-up suggestion when the parent was already saved as Yes (the job says nothing about the parent)', async () => {
    const { done, suggested } = await ask(() => modelAnswer({ [Q.aiPurpose]: aiText, [Q.phiDetail]: phiText }), { 'basics.usesAI': true });
    // PHI is not saved as Yes and the job does not suggest it, so only the AI follow-up stays.
    expect(suggested).toEqual({ 'basics.aiPurpose': aiText.value });
    expect(done).toMatchObject({ suggestionCount: 1, dropped: 1 });
  });

  it('drops a follow-up suggestion when neither the job suggests Yes for its parent nor the saved answer is Yes, and counts it', async () => {
    const { done, suggested } = await ask(() => modelAnswer({ [Q.aiPurpose]: aiText, [Q.phiDetail]: phiText }));
    expect(suggested).toEqual({});
    expect(done).toMatchObject({ status: 'succeeded', suggestionCount: 0, dropped: 2 });
  });

  it('drops a follow-up when the job suggests No for the parent, and when the saved parent answer is No', async () => {
    const asNo = await ask(() => modelAnswer({ [Q.usesAI]: { value: false, quote: 'We do not expect to use AI' }, [Q.aiPurpose]: aiText }));
    expect(asNo.suggested).toEqual({ 'basics.usesAI': false });
    expect(asNo.done).toMatchObject({ suggestionCount: 1, dropped: 1 });
    const savedNo = await ask(() => modelAnswer({ [Q.aiPurpose]: aiText }), { 'basics.usesAI': false });
    expect(savedNo.suggested).toEqual({});
    expect(savedNo.done).toMatchObject({ suggestionCount: 0, dropped: 1 });
  });

  it('keeps both follow-ups when both parents are Yes, and the parent suggestion is still only a suggestion', async () => {
    const { w, suggested } = await ask(() =>
      modelAnswer({
        [Q.usesAI]: { value: true, quote: 'We would use AI to pick the best reminder time for each patient.' },
        [Q.aiPurpose]: aiText,
        [Q.involvesPHI]: { value: true, quote: 'It would read appointment dates and clinic names' },
        [Q.phiDetail]: phiText,
      }),
    );
    expect(Object.keys(suggested).sort()).toEqual(['basics.aiPurpose', 'basics.involvesPHI', 'basics.phiDetail', 'basics.usesAI']);
    const stored = await w.rt.deps.submissionReader.load(w.id);
    expect(stored?.answers['basics.aiPurpose']).toBeUndefined();
    expect(stored?.answers['basics.usesAI']).toBeUndefined();
  });
});

describe('running again', () => {
  it('supersedes earlier pending suggestions, keeps decided ones, and lists only the latest run plus decided ones', async () => {
    const w = await aiWorld(undefined, { respond: (_r, n) => (n === 1 ? goodResponse() : modelAnswer({ [Q.title]: { value: 'Second title', quote: 'automated text reminders' } })) });
    await request(w);
    await w.rt.queue.idle();
    const first = (await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body.items as { id: string; questionId: string }[];
    await w.call('ai.decideSuggestion', 'sam', { params: { id: w.id, sid: first.find((s) => s.questionId === 'basics.usesAI')!.id }, body: { decision: 'reject' } });
    await request(w);
    await w.rt.queue.idle();
    const second = (await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body.items as { id: string; questionId: string; status: string; proposedValue: unknown }[];
    expect(second.map((s) => `${s.questionId}:${s.status}`).sort()).toEqual(['basics.title:pending', 'basics.usesAI:rejected']);
    expect(second.find((s) => s.questionId === 'basics.title')?.proposedValue).toBe('Second title');
    const old = await w.call('ai.decideSuggestion', 'sam', { params: { id: w.id, sid: first.find((s) => s.questionId === 'basics.title')!.id }, body: { decision: 'reject' } });
    expect(old.status).toBe(409);
  });
});

describe('no fake AI in the running app', () => {
  it('with the default wiring (no key) a request ends failed not_configured and leaves every answer alone', async () => {
    const { buildTestDeps } = await import('../helpers/deps.ts');
    const { PEOPLE, apiFor } = await import('../helpers/api.ts');
    const rt = await buildTestDeps({ people: PEOPLE });
    const call = apiFor(rt.deps);
    const id = (await call('submissions.create', 'sam', { body: { typeId: 'innovation' } })).body.view.id as string;
    await call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: ROUND1_COMPLETE, expectedVersion: 1 } });
    const before = await rt.deps.submissionReader.load(id);
    const r = await call('ai.requestJob', 'sam', { params: { id }, body: { task: 'prefill', narrative: NARRATIVE } });
    await rt.queue.idle();
    const job = await call('ai.getJob', 'sam', { params: { id, jobId: r.body.jobId } });
    expect(job.body).toMatchObject({ status: 'failed', errorCode: 'not_configured' });
    expect(await rt.deps.submissionReader.load(id)).toEqual(before);
    expect((await call('ai.listSuggestions', 'sam', { params: { id } })).body.items).toEqual([]);
  });
});
