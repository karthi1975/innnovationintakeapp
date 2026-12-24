// T8 (ADR-E7): the true count of AI points left out because their quote was not found. One reason only ("quote"), saved on the job by the
// worker, sent with the draft's context to staff, never to a requester, and read with the job the context already loads (no extra read).
import { describe, expect, it, vi } from 'vitest';
import type { DoorsOverview } from '@intake/shared/api/doors';
import type { LlmRequest } from '@intake/shared/ports/index';
import type { Definition, Question } from '@intake/shared/definitions/types';
import { answerFor, doorDraftWorld, Q, REQUIREMENT } from './doorDraftWorld.ts';

const THIRD = 'dd.third';
const FOURTH = 'dd.fourth';
const GONE_A = 'words that are nowhere in this request (alpha)';
const GONE_B = 'words that are nowhere in this request (beta)';
const SECOND_QUOTE_OK = 'reminds patients by text message';

/** Two more questions on the door's view, so one draft can keep one point, lose two to unfound quotes, and meet one that is already answered. */
const withThird = (d: Definition): void => {
  const extra = (id: string, label: string): Question => ({ id, sectionId: 's1', label, type: 'longText', groups: [1], required: false, scope: 'door' });
  d.questions = [...d.questions, extra(THIRD, 'Anything else for security?'), extra(FOURTH, 'Any vendor for security?')];
  d.views = d.views.map((v) => (v.id === 'door.draft' ? { ...v, questionIds: [...v.questionIds, THIRD, FOURTH] } : v));
};

const twoUnfoundOneAnswered = (r: LlmRequest): unknown =>
  answerFor(r, {
    'Summarise the security impact': { value: 'Impact', quote: SECOND_QUOTE_OK },
    'Does it need a fast review?': { value: true, quote: GONE_A },
    'Anything else for security?': { value: 'More', quote: GONE_B },
    'Any vendor for security?': { value: 'Acme', quote: SECOND_QUOTE_OK },
  });

async function world(respond: (r: LlmRequest) => unknown = twoUnfoundOneAnswered) {
  const w = await doorDraftWorld({ respond, mutate: withThird });
  // The fourth question is answered by a person before the draft is asked for.
  await w.call('doors.saveAnswers', 'dana', { params: { id: w.id }, body: { requirementId: REQUIREMENT, answers: { [FOURTH]: 'Typed by the analyst' }, baseRevs: { [FOURTH]: 0 } } });
  const overview = async (who: string) => (await w.call('doors.get', who, { params: { id: w.id } })).body as DoorsOverview;
  const context = async (who: string) => (await overview(who)).requirements?.find((r) => r.requirementId === REQUIREMENT)?.draftContext;
  return { ...w, overview, context };
}

describe('T8: leftOut', () => {
  it('two unfound quotes and one "already answered" give leftOut 2, to staff of the domain and the coordinator', async () => {
    const w = await world();
    const asked = await w.run();
    const job = (await w.rt.deps.aiJobs.getJob(w.id, asked.body.jobId))!;
    expect(job.dropped).toBe(3);
    expect(job.leftOut).toBe(2);
    for (const who of ['dana', 'dev', 'bea']) expect((await w.context(who))?.leftOut, who).toBe(2);
  });

  it('is absent when it is 0', async () => {
    const w = await world((r) => answerFor(r, { 'Summarise the security impact': { value: 'Impact', quote: SECOND_QUOTE_OK }, 'Any vendor for security?': { value: 'Acme', quote: SECOND_QUOTE_OK } }));
    const asked = await w.run();
    const job = (await w.rt.deps.aiJobs.getJob(w.id, asked.body.jobId))!;
    expect(job.dropped).toBe(1);
    expect(Object.keys(job)).not.toContain('leftOut');
    const ctx = await w.context('dana');
    expect(ctx).toBeDefined();
    expect(Object.keys(ctx!)).not.toContain('leftOut');
  });

  it('is absent for a job saved before the count existed', async () => {
    const w = await world();
    const asked = await w.run();
    const job = (await w.rt.deps.aiJobs.getJob(w.id, asked.body.jobId))!;
    const { leftOut: _gone, ...older } = job;
    void _gone;
    await w.rt.deps.aiJobs.updateJob(older, 'succeeded');
    expect(Object.keys((await w.context('dana'))!)).not.toContain('leftOut');
  });

  it('never reaches the requester, a reviewer of another domain, or an outsider', async () => {
    const w = await world();
    await w.run();
    for (const who of ['sam', 'lena', 'rae', 'jamie']) {
      const res = await w.call('doors.get', who, { params: { id: w.id } });
      expect(JSON.stringify(res.body), who).not.toContain('leftOut');
    }
    expect(JSON.stringify((await w.call('doors.get', 'sam', { params: { id: w.id } })).body)).not.toContain('draftContext');
  });

  it('is not part of the job response a requester or anyone else polls', async () => {
    const w = await world();
    const asked = await w.run();
    for (const who of ['dana', 'sam']) {
      const res = await w.call('ai.getJob', who, { params: { id: w.id, jobId: asked.body.jobId } });
      expect(JSON.stringify(res.body), who).not.toContain('leftOut');
    }
  });

  it('adds no read: the doors view still reads the job once and the suggestions once', async () => {
    const w = await world();
    await w.run();
    const getJob = vi.spyOn(w.rt.deps.aiJobs, 'getJob');
    const list = vi.spyOn(w.rt.deps.aiSuggestions, 'list');
    await w.overview('dana');
    expect(getJob).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('keeps no quote, and no count, in a log', async () => {
    const w = await world();
    await w.run();
    const logs = JSON.stringify(w.rt.logger.events);
    for (const m of [GONE_A, GONE_B, SECOND_QUOTE_OK, 'leftOut']) expect(logs, m).not.toContain(m);
    expect(Q.summary).toBeTruthy();
  });
});
