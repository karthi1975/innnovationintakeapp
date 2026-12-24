// T7 (ADR-E3): each kept quote of a doorDraft@2 draft carries the id of the answer it was found in. The id is set by our code from the
// matched line; the prompt is unchanged; a job queued without ids still runs; the id travels exactly where the quote already travels.
import { describe, expect, it } from 'vitest';
import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import type { Definition } from '@intake/shared/definitions/types';
import type { LlmRequest, RequestIndexEntry } from '@intake/shared/ports/index';
import type { AiJob } from '@intake/shared/ports/ai';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import { TableRetrievalIndex } from '../../src/adapters/table/repositories/TableRetrievalIndex.ts';
import { answersSectionFromSource, buildDoorDraftV2Request, doorDraftConfigFor, doorDraftTargets, interpretDoorDraftV2 } from '../../src/ai/tasks/doorDraft.ts';
import { requestDoorDraft } from '../../src/usecases/ai/index.ts';
import { rebuildIndex } from '../../src/usecases/retrieval/index.ts';
import type { Thresholds } from '../../src/retrieval/thresholds.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import { PEOPLE_DOORS, TYPE_ID } from '../contracts/doors.world.ts';
import { FakeLlmClient } from '../fakes/llm/FakeLlmClient.ts';
import { answerFor, doorDraftWorld, draftDefinition, PLAIN_LABEL, Q, REQUIREMENT } from './doorDraftWorld.ts';

const T: Thresholds = { tauWords: 0.2, tauMeaning: null };
const AT = '2026-01-05T09:00:00.000Z';
const SHARED = 'The tool reminds patients by text message the day before a visit';
const HERE_QUOTE = 'reminds patients by text message';
const URGENT_QUOTE = 'Is it urgent?: Yes';

const respond = (request: LlmRequest): unknown => {
  const props = request.jsonSchema['properties'] as Record<string, unknown> | undefined;
  const brief = [{ text: 'Patients get text messages.', quote: HERE_QUOTE }];
  if (!props?.['answers']) return { brief, comparisons: [{ ref: 'P1', point: 'An earlier service was reviewed.', quoteHere: HERE_QUOTE, quoteThere: SHARED }] };
  const answers = answerFor({ ...request, jsonSchema: props['answers'] as Record<string, unknown> }, {
    'Summarise the security impact': { value: 'Text reminders to patients', quote: HERE_QUOTE },
    'Does it need a fast review?': { value: true, quote: URGENT_QUOTE },
  });
  return props['brief'] === undefined ? { answers } : { answers, brief };
};

const configure = (d: Definition): void => {
  d.retrieval = { corpora: [{ id: 'requests', kind: 'requests', questionIds: ['basics.title', 'req.plain'], audience: 'staff' }] };
  d.questions = d.questions.map((q) => (q.id === 'gov.decision' ? { ...q, decisionOutcome: true as const } : q));
  for (const c of d.aiTasks) if (c.kind === 'doorDraft' && c.domains?.[0] === 'security') Object.assign(c, { version: 2, retrieval: { corpusId: 'requests', maxItems: 3 } });
};

async function makeWorld(withPast: boolean) {
  const w = await doorDraftWorld({ llm: new FakeLlmClient(respond), mutate: configure, answers: { 'req.plain': `${SHARED}.` } });
  const { rt } = w;
  rt.deps.retrieval = { index: new TableRetrievalIndex<RequestIndexEntry>(rt.table), embed: false };
  if (withPast) {
    const agg: SubmissionAggregate = makeAggregate({
      typeId: TYPE_ID,
      definitionVersion: 1,
      stage: 'decided',
      previousStage: 'governance',
      reference: 'DT-2025-0001',
      submitter: { oid: PEOPLE_DOORS['jamie']!.oid, name: 'Jamie', email: 'jamie@example.test' },
      title: 'Reminders DT-2025-0001',
      answers: { 'basics.title': 'Reminders DT-2025-0001', 'req.plain': `${SHARED} and stores the replies.`, 'gov.decision': 'approved' } as never,
      domainReviews: ['security', 'legal'].map((domain) => ({ domain, status: 'signedOff' as const, openedAt: AT, signedOffAt: AT })),
    });
    await rt.deps.submissionWriter.create(agg, []);
    await rebuildIndex({ ...rt.deps, retrieval: rt.deps.retrieval }, PEOPLE_DOORS['ada']!, TYPE_ID);
  }
  const ask = async (who: string) => {
    const r = await requestDoorDraft(rt.deps, PEOPLE_DOORS[who]!, w.id, REQUIREMENT, { thresholds: T });
    await rt.queue.idle();
    return r;
  };
  const list = async (who: string) => (await w.call('ai.listSuggestions', who, { params: { id: w.id } })).body as { items?: AiSuggestionResponse[] };
  return { ...w, ask, list };
}

describe('T7: the question id stored with a quote', () => {
  it('stores the id of the answer on a drafted answer, a brief point and a comparison', async () => {
    const w = await makeWorld(true);
    await w.ask('dana');
    const payloads = (await w.rt.deps.aiSuggestions.list(w.id)).map((s) => s.payload as Record<string, unknown>);
    const answers = payloads.filter((p) => p['kind'] === undefined);
    expect(answers.find((p) => p['questionId'] === Q.summary)).toMatchObject({ quoteQuestionId: 'req.plain' });
    expect(answers.find((p) => p['questionId'] === Q.urgent)).toMatchObject({ quoteQuestionId: 'req.urgent' });
    expect(payloads.find((p) => p['kind'] === 'brief')).toMatchObject({ quote: HERE_QUOTE, quoteLabel: PLAIN_LABEL, quoteQuestionId: 'req.plain' });
    const comparison = payloads.find((p) => p['kind'] === 'comparison')!;
    expect(comparison).toMatchObject({ quoteHere: HERE_QUOTE, quoteHereQuestionId: 'req.plain' });
    // Nothing for the past request's side.
    expect(Object.keys(comparison).filter((k) => /QuestionId/.test(k))).toEqual(['quoteHereQuestionId']);
  });

  it('the direct call (no past request) stores it too', async () => {
    const w = await makeWorld(false);
    await w.ask('dana');
    const payloads = (await w.rt.deps.aiSuggestions.list(w.id)).map((s) => s.payload as Record<string, unknown>);
    expect(payloads.find((p) => p['kind'] === 'brief')).toMatchObject({ quoteQuestionId: 'req.plain' });
  });

  it('staff of the domain and the coordinator get the id in the response', async () => {
    const w = await makeWorld(true);
    await w.ask('dana');
    for (const who of ['dana', 'dev', 'bea']) {
      const items = (await w.list(who)).items!;
      expect(items.find((s) => s.kind === 'brief'), who).toMatchObject({ quoteQuestionId: 'req.plain' });
      expect(items.find((s) => s.kind === 'comparison'), who).toMatchObject({ quoteHereQuestionId: 'req.plain' });
      expect(items.find((s) => s.kind === undefined && s.questionId === Q.urgent), who).toMatchObject({ quoteQuestionId: 'req.urgent' });
    }
  });

  it('the requester, another domain\'s reviewer and an outsider get no brief quote, comparison quote or id', async () => {
    const w = await makeWorld(true);
    await w.ask('dana');
    for (const who of ['sam', 'lena', 'jamie', 'rae']) {
      const res = await w.call('ai.listSuggestions', who, { params: { id: w.id } });
      const items = res.status === 200 ? ((res.body as { items: AiSuggestionResponse[] }).items) : [];
      expect(items.filter((s) => s.kind !== undefined), who).toEqual([]);
      const text = JSON.stringify(res.body);
      expect(text, who).not.toContain('Patients get text messages');
      expect(text, who).not.toContain('quoteHereQuestionId');
      // The id of a brief point or comparison never reaches them. (A drafted answer of the domain is staff-only for the requester.)
      for (const s of items) if (s.kind === undefined) expect(s.quoteQuestionId === undefined || s.quote !== '', who).toBe(true);
    }
    const requester = (await w.call('ai.listSuggestions', 'sam', { params: { id: w.id } })).body as { items: AiSuggestionResponse[] };
    expect(requester.items.some((s) => s.quoteQuestionId !== undefined)).toBe(false);
    const legal = (await w.list('lena')).items ?? [];
    expect(legal.some((s) => s.kind !== undefined)).toBe(false);
  });

  it('an id is never sent without its quote', async () => {
    const w = await makeWorld(true);
    await w.ask('dana');
    for (const who of ['dana', 'sam', 'lena', 'jamie', 'rae']) {
      const res = await w.call('ai.listSuggestions', who, { params: { id: w.id } });
      const items = res.status === 200 ? ((res.body as { items: AiSuggestionResponse[] }).items) : [];
      for (const s of items) {
        if (s.quoteQuestionId !== undefined) expect(s.quote, who).not.toBe('');
        if (s.quoteHereQuestionId !== undefined) expect(s.quoteHere, who).toBeTruthy();
      }
    }
  });

  it('keeps no quote and no id in a log or in the finished job', async () => {
    const w = await makeWorld(true);
    const asked = await w.ask('dana');
    const logs = JSON.stringify(w.rt.logger.events);
    expect(logs).not.toContain(HERE_QUOTE);
    expect(logs).not.toContain('req.plain');
    expect(logs).not.toContain('quoteQuestionId');
    expect(JSON.stringify(await w.rt.deps.aiJobs.getJob(w.id, asked.jobId))).not.toContain('req.plain');
  });
});

describe('T7: the prompt does not change', () => {
  const world = () => {
    const def = draftDefinition();
    configure(def);
    const config = doorDraftConfigFor(def, 'security')!;
    return { def, targets: doorDraftTargets(def, config) };
  };

  it('is the same character for character with or without ids on the lines', async () => {
    const { targets } = world();
    const bare = [{ label: PLAIN_LABEL, text: SHARED }, { label: 'Is it urgent?', text: 'Yes' }];
    const withIds = [{ label: PLAIN_LABEL, text: SHARED, questionId: 'req.plain' }, { label: 'Is it urgent?', text: 'Yes', questionId: 'req.urgent' }];
    const flat = bare.map((l) => `${l.label}: ${l.text}`).join('\n');
    const a = buildDoorDraftV2Request({ targets, answers: answersSectionFromSource(flat, bare), mode: 'json_schema' }).request;
    const b = buildDoorDraftV2Request({ targets, answers: answersSectionFromSource(flat, withIds), mode: 'json_schema' }).request;
    expect(JSON.stringify(b.messages)).toBe(JSON.stringify(a.messages));
    expect(JSON.stringify(b.messages)).not.toContain('req.plain');
    expect(JSON.stringify(b.jsonSchema)).toBe(JSON.stringify(a.jsonSchema));
  });

  it('a job queued without ids (or with the flat text only) gives items without an id', async () => {
    const { targets } = world();
    const bare = [{ label: PLAIN_LABEL, text: SHARED }];
    const flat = `${PLAIN_LABEL}: ${SHARED}`;
    for (const lines of [bare, undefined]) {
      const built = buildDoorDraftV2Request({ targets, answers: answersSectionFromSource(flat, lines), mode: 'json_schema' });
      const key = Object.keys(built.request.jsonSchema['properties'] as object);
      expect(key).toContain('answers');
      const out = interpretDoorDraftV2({ answers: {}, brief: [{ text: 'Reminders.', quote: HERE_QUOTE }] }, built);
      expect(out.brief).toHaveLength(1);
      expect(Object.keys(out.brief[0]!)).not.toContain('quoteQuestionId');
    }
  });

  it('a stored job without ids still runs and stores items without an id', async () => {
    const w = await makeWorld(false);
    const job: AiJob = {
      id: 'JOBLEGACY0001',
      submissionId: w.id,
      task: 'doorDraft',
      domain: 'security',
      status: 'queued',
      requestedBy: PEOPLE_DOORS['dana']!.oid,
      createdAt: AT,
      inputText: `${PLAIN_LABEL}: ${SHARED}.`,
      inputLines: [{ label: PLAIN_LABEL, text: `${SHARED}.` }],
    };
    await w.rt.deps.aiJobs.createJob(job);
    await w.rt.deps.jobQueue.enqueue({ submissionId: w.id, jobId: job.id });
    await w.rt.queue.idle();
    expect((await w.rt.deps.aiJobs.getJob(w.id, job.id))?.status).toBe('succeeded');
    const brief = (await w.rt.deps.aiSuggestions.list(w.id)).map((s) => s.payload as Record<string, unknown>).find((p) => p['kind'] === 'brief');
    expect(brief).toMatchObject({ quote: HERE_QUOTE });
    expect(Object.keys(brief!)).not.toContain('quoteQuestionId');
  });
});
