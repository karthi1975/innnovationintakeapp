// R2: our own question label is never the requester's word. A door draft job carries the answers as labelled lines, so a quote made
// only of label text is dropped, and "label: answer" is kept only when the answer part is in the answer. Fake client only: no network.
import { describe, expect, it } from 'vitest';
import type { LlmRequest } from '@intake/shared/ports/index';
import { startAiJob } from '../../src/usecases/ai/startJob.ts';
import { answerFor, doorDraftWorld, Q } from './doorDraftWorld.ts';

type World = Awaited<ReturnType<typeof doorDraftWorld>>;

// Version 2 asks for {answers, brief}; version 1 for the answers alone.
const respondWith = (quote: string) => (request: LlmRequest): unknown => {
  const props = request.jsonSchema['properties'] as Record<string, { properties?: object }>;
  const picks = { 'Summarise the security impact': { value: 'The request is urgent.', quote } };
  return props['answers'] ? { answers: answerFor({ ...request, jsonSchema: props['answers'] as never }, picks), brief: [] } : answerFor(request, picks);
};

const asVersion = (version: 2 | undefined) => (d: { aiTasks: { kind: string; version?: number }[] }): void => {
  for (const c of d.aiTasks) if (c.kind === 'doorDraft' && version) c.version = version;
};

const stored = async (w: World) => (await w.suggestions()).filter((s) => s.questionId === Q.summary);

for (const version of [undefined, 2] as const) {
  describe(`door draft version ${version ?? 1}: the label is not the requester's word`, () => {
    it('drops a quote that is only our question label', async () => {
      const w = await doorDraftWorld({ respond: respondWith('Is it urgent?'), answers: { 'req.urgent': false }, mutate: asVersion(version) as never });
      await w.run();
      expect(await stored(w)).toEqual([]);
    });

    it('drops a longer quote made only of the label of another question', async () => {
      const w = await doorDraftWorld({ respond: respondWith('What will the tool do?'), mutate: asVersion(version) as never });
      await w.run();
      expect(await stored(w)).toEqual([]);
    });

    it('keeps a quote from the answer, and trims "label: answer" to the answer when the answer part is in it', async () => {
      const w = await doorDraftWorld({ respond: respondWith('Is it urgent?: Yes'), answers: { 'req.urgent': true }, mutate: asVersion(version) as never });
      await w.run();
      const [s] = await stored(w);
      expect(s?.quote).toBe('Yes');
    });

    it('drops "label: words" when the words after the label are not in that answer', async () => {
      const w = await doorDraftWorld({ respond: respondWith('Is it urgent?: Yes'), answers: { 'req.urgent': false }, mutate: asVersion(version) as never });
      await w.run();
      expect(await stored(w)).toEqual([]);
    });

    it('still runs a job queued before labelled lines existed (flat text only)', async () => {
      const w = await doorDraftWorld({ respond: respondWith('reminds patients by text message'), mutate: asVersion(version) as never });
      const asked = await w.draft('dana');
      const jobId = (asked.body as { jobId: string }).jobId;
      const job = (await w.rt.deps.aiJobs.getJob(w.id, jobId))!;
      expect(job.inputLines?.length).toBeGreaterThan(0);
      const { inputLines: _gone, ...old } = job;
      void _gone;
      await w.rt.deps.aiJobs.updateJob(old, 'queued');
      await w.rt.queue.idle();
      const [s] = await stored(w);
      expect(s?.quote).toBe('reminds patients by text message');
    });

    it('does not keep the labelled lines on the job once it ends', async () => {
      const w = await doorDraftWorld({ respond: respondWith('reminds patients by text message'), mutate: asVersion(version) as never });
      const asked = await w.draft('dana');
      await w.rt.queue.idle();
      const job = (await w.rt.deps.aiJobs.getJob(w.id, (asked.body as { jobId: string }).jobId))!;
      expect(job.inputLines).toBeUndefined();
      expect(job.inputText).toBeUndefined();
    });
  });
}

describe('B6: a job the queue refuses', () => {
  it('ends as failed and keeps neither the request text nor the labelled lines, and frees the lock', async () => {
    const w = await doorDraftWorld({ respond: respondWith('reminds patients by text message') });
    let created: string | undefined;
    const aiJobs = Object.assign(Object.create(w.rt.deps.aiJobs), {
      createJob: async (job: { id: string }) => {
        created = job.id;
        return w.rt.deps.aiJobs.createJob(job as never);
      },
    });
    const deps = { ...w.rt.deps, aiJobs, jobQueue: { enqueue: async () => Promise.reject(new Error('queue down')) } };
    const asked = startAiJob(deps as never, { oid: 'dana' } as never, w.id, 'doorDraft', 'security', 'Question: answer', undefined, [{ label: 'Question', text: 'answer' }]);
    await expect(asked).rejects.toThrow('queue down');
    const job = (await w.rt.deps.aiJobs.getJob(w.id, created!))!;
    expect(job.status).toBe('failed');
    expect(job.errorCode).toBe('unavailable');
    expect(job.inputText).toBeUndefined();
    expect(job.inputLines).toBeUndefined();
    expect(await w.rt.deps.aiJobs.lockOwner(w.id, 'doorDraft', 'security', Math.floor(Date.now() / 1000))).toBeNull();
  });
});
