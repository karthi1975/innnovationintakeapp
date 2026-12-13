// AS-6: the AI and the approved sponsor list (ARCH-approved-sponsors 3.5 and section 6, AI cases).
import { describe, expect, it } from 'vitest';
import type { Question } from '@intake/shared/definitions/types';
import type { SponsorRecord } from '@intake/shared/ports/sponsors';
import { buildPrefillRequest, interpretPrefill, summariseDrops, PREFILL_PROMPT_VERSION } from '../../src/ai/tasks/prefill.ts';
import { ROUND1_COMPLETE } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { apiFor, PEOPLE } from '../helpers/api.ts';
import { FakeLlmClient } from '../fakes/llm/FakeLlmClient.ts';
import { ID_OF, Q, modelAnswer } from './aiHelpers.ts';

void ROUND1_COMPLETE;
const actor = { oid: 'oid-ada', name: 'Ada Admin' };
const at = '2026-01-01T00:00:00.000Z';
const record = (id: string, name: string, active = true): SponsorRecord => ({
  id,
  name,
  email: `${id}@example.org`,
  emailKey: `${id}@example.org`,
  department: 'Example Department',
  title: 'Example Title',
  active,
  createdAt: at,
  createdBy: actor,
  updatedAt: at,
  updatedBy: actor,
  version: 1,
});

const question: Question = { id: 'x.sponsor', type: 'approvedSponsor', label: 'Who is your sponsor?', sectionId: 'strategic' } as unknown as Question;
const keys = [{ key: 'q1', question }];
const NARRATIVE = 'Maria Gomez would be the sponsor. We also talked to Pat Nobody.';
const reply = (value: unknown, quote = 'Maria Gomez would be the sponsor.') => ({ q1: { value, quote } });

describe('prompt version', () => {
  it('is prefill@3', () => expect(PREFILL_PROMPT_VERSION).toBe('prefill@3'));
});

describe('interpretPrefill with the approved sponsor list', () => {
  const list = [record('s1', 'Maria Gomez'), record('s2', 'Lee Example'), record('s3', 'Old Timer', false)];

  it('turns a quoted name that matches one active sponsor into that sponsor snapshot with its id', () => {
    const out = interpretPrefill(reply('maria  GOMEZ'), keys, NARRATIVE, list);
    expect(out.drops).toEqual([]);
    expect(out.kept).toEqual([
      {
        questionId: 'x.sponsor',
        value: { displayName: 'Maria Gomez', mail: 's1@example.org', title: 'Example Title', department: 'Example Department', sponsorId: 's1' },
        quote: 'Maria Gomez would be the sponsor.',
      },
    ]);
  });

  it('drops a name that is not on the list and counts it as sponsorNotOnList', () => {
    const out = interpretPrefill(reply('Pat Nobody', 'We also talked to Pat Nobody.'), keys, NARRATIVE, list);
    expect(out.kept).toEqual([]);
    expect(out.drops).toEqual([{ reason: 'sponsorNotOnList', questionId: 'x.sponsor' }]);
  });

  it('drops a name that belongs only to an inactive sponsor', () => {
    const out = interpretPrefill(reply('Old Timer', 'Maria Gomez would be the sponsor.'), keys, 'Maria Gomez would be the sponsor. Old Timer', list);
    expect(out.kept).toEqual([]);
    expect(out.drops).toEqual([{ reason: 'sponsorNotOnList', questionId: 'x.sponsor' }]);
  });

  it('drops a name that matches two active sponsors', () => {
    const out = interpretPrefill(reply('Maria Gomez'), keys, NARRATIVE, [record('s1', 'Maria Gomez'), record('s9', 'maria gomez')]);
    expect(out.kept).toEqual([]);
    expect(out.drops).toEqual([{ reason: 'sponsorNotOnList', questionId: 'x.sponsor' }]);
  });

  it('keeps the quote check first: a quote that is not in the description is a quote drop, even for a listed name', () => {
    const out = interpretPrefill(reply('Maria Gomez', 'Maria Gomez insisted on it.'), keys, NARRATIVE, list);
    expect(out.drops).toEqual([{ reason: 'quote', questionId: 'x.sponsor' }]);
  });

  it('with no list given (the test directory mode) it still suggests the typed name', () => {
    const out = interpretPrefill(reply('Pat Nobody', 'We also talked to Pat Nobody.'), keys, NARRATIVE);
    expect(out.kept[0]?.value).toEqual({ displayName: 'Pat Nobody', manual: true });
  });

  it('counts sponsorNotOnList in the totals', () => {
    const s = summariseDrops([{ reason: 'sponsorNotOnList', questionId: 'x.sponsor' }]);
    expect(s.by.sponsorNotOnList).toBe(1);
    expect(s.total).toBe(1);
  });
});

describe('the request to the model', () => {
  const secret = 'Zelda Listed';
  it('is prefill@3 and carries no sponsor name from the list', () => {
    const { request } = buildPrefillRequest({ targets: [question], narrative: NARRATIVE, mode: 'json_schema' });
    expect(request.promptVersion).toBe('prefill@3');
    const text = JSON.stringify(request);
    expect(text).not.toContain(secret);
    expect(text).toContain('Who is your sponsor?');
    expect(text).toMatch(/never guess|only a name written in the description/i);
  });
});

describe('the prefill job against the stored sponsor list', () => {
  async function world(respond: () => unknown) {
    const fake = new FakeLlmClient(respond);
    const rt = await buildTestDeps({ people: PEOPLE, llm: fake });
    // Make the sponsor question of the published definition an approved-sponsor question.
    const base = (await rt.deps.definitions.getPublished('innovation'))!;
    const def = { ...base, questions: base.questions.map((q) => (q.id === ID_OF[Q.sponsor] ? { ...q, type: 'approvedSponsor' as const } : q)) };
    await rt.deps.definitionStore.publish('innovation', def, base.version, 'sponsor type', 'system:test');
    await rt.deps.sponsors.create({ id: 's1', name: 'Maria Gomez', email: 'maria@example.org', department: 'Example Department', title: 'Example Title', active: true }, actor, at);
    await rt.deps.sponsors.create({ id: 's2', name: 'Old Timer', email: 'old@example.org', department: 'Example Department', title: 'Example Title', active: false }, actor, at);
    const call = apiFor(rt.deps);
    const id = (await call('submissions.create', 'sam', { body: { typeId: 'innovation' } })).body.view.id as string;
    const run = async (narrative: string) => {
      const r = await call('ai.requestJob', 'sam', { params: { id }, body: { task: 'prefill', narrative } });
      await rt.queue.idle();
      const job = await rt.deps.aiJobs.getJob(id, r.body.jobId);
      const list = await call('ai.listSuggestions', 'sam', { params: { id } });
      return { job, items: list.body.items as Array<{ questionId: string; proposedValue: unknown }>, events: rt.logger.events };
    };
    return { run, fake, rt, id, call };
  }

  it('suggests the sponsor record, with its id, when the description names one active sponsor', async () => {
    const narrative = 'Maria Gomez would be the sponsor of this idea.';
    const w = await world(() => modelAnswer({ [Q.sponsor]: { value: 'Maria Gomez', quote: 'Maria Gomez would be the sponsor' } }));
    const { job, items } = await w.run(narrative);
    expect(job).toMatchObject({ status: 'succeeded', promptVersion: 'prefill@3', dropped: 0 });
    expect(items.find((i) => i.questionId === 'strat.sponsor')?.proposedValue).toMatchObject({ sponsorId: 's1', displayName: 'Maria Gomez', mail: 'maria@example.org' });
    expect(JSON.stringify(w.fake.requests)).not.toContain('maria@example.org');
  });

  it('suggests nothing and counts sponsorNotOnList in the job log and in the history for an unlisted or inactive name', async () => {
    const narrative = 'Pat Nobody would be the sponsor of this idea.';
    const w = await world(() => modelAnswer({ [Q.sponsor]: { value: 'Pat Nobody', quote: 'Pat Nobody would be the sponsor' } }));
    const { job, items, events } = await w.run(narrative);
    expect(job).toMatchObject({ status: 'succeeded', dropped: 1 });
    expect(items.find((i) => i.questionId === 'strat.sponsor')).toBeUndefined();
    const log = events.find((e) => e.event.kind === 'aiJob')?.event as { droppedBy?: Record<string, number>; droppedQuestionIds?: string[] };
    expect(log.droppedBy?.['sponsorNotOnList']).toBe(1);
    expect(log.droppedQuestionIds).toEqual(['strat.sponsor']);
    const hist = (await w.rt.deps.submissionReader.history(w.id, { staff: true })).items.find((e) => e.action === 'ai.generated');
    expect((hist?.detail as { droppedBy: Record<string, number> }).droppedBy['sponsorNotOnList']).toBe(1);
  });

  it('never sends the list: a listed name that is not in the description is not in the request', async () => {
    const w = await world(() => modelAnswer({}));
    await w.run('We need a sponsor but have not picked one.');
    expect(JSON.stringify(w.fake.requests)).not.toMatch(/Maria Gomez|Old Timer|maria@example\.org/);
  });
});
