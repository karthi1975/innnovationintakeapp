// IR-A7: the index lifecycle (ARCH-ai-assistance 2.0.5, ADR-A7). Fakes only: no network, no embedding or AI endpoint.
import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION, REQUEST_TYPE_CATALOG } from '@intake/shared/definitions/seed/index';
import type { Definition } from '@intake/shared/definitions/types';
import { LlmError } from '@intake/shared/ports/errors';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, type EmbeddingClient, type EmbeddingResponse, type RequestIndexEntry } from '@intake/shared/ports/index';
import { TableRetrievalIndex } from '../../src/adapters/table/repositories/TableRetrievalIndex.ts';
import { bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { rebuildIndex, requestCorpusKey } from '../../src/usecases/retrieval/index.ts';
import { apiFor, PEOPLE, ROUND1_COMPLETE } from '../helpers/api.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { FakeEmbeddingClient } from '../fakes/llm/FakeEmbeddingClient.ts';

const TEXT_MARKER = 'LIFECYCLEMARKER-71c4';
const INDEXED = ['basics.title', 'strat.problem', 'basics.beneficiaries'];

const withRetrieval = (def: Definition): Definition => ({ ...def, retrieval: { corpora: [{ id: 'requests', kind: 'requests', questionIds: INDEXED, audience: 'staff' }] } });

class FailingEmbeddings implements EmbeddingClient {
  calls = 0;
  async embed(): Promise<EmbeddingResponse> {
    this.calls += 1;
    throw new LlmError('unavailable');
  }
}

interface World {
  rt: TestRuntime;
  call: ReturnType<typeof apiFor>;
  index: TableRetrievalIndex<RequestIndexEntry>;
  embeddings: FakeEmbeddingClient | FailingEmbeddings;
}

async function world(opts: { retrieval?: boolean; wired?: boolean; embed?: boolean; failing?: boolean } = {}): Promise<World> {
  const rt = await buildTestDeps({ people: PEOPLE, bootstrap: false, testSponsor: true });
  const def = opts.retrieval === false ? INNOVATION_DEFINITION : withRetrieval(INNOVATION_DEFINITION);
  await bootstrapDefinitions({ definitions: rt.definitions, store: rt.definitions }, { catalog: REQUEST_TYPE_CATALOG, definitions: { [def.typeId]: def } });
  const index = new TableRetrievalIndex<RequestIndexEntry>(rt.table);
  const embeddings = opts.failing ? new FailingEmbeddings() : new FakeEmbeddingClient();
  if (opts.wired !== false) rt.deps.retrieval = { index, embeddings, embed: opts.embed ?? false };
  return { rt, call: apiFor(rt.deps), index, embeddings };
}

const create = async (w: World, who = 'sam'): Promise<{ id: string; version: number }> => {
  const r = await w.call('submissions.create', who, { body: { typeId: 'innovation' } });
  expect(r.status).toBe(201);
  return { id: r.body.view.id as string, version: r.body.view.version as number };
};

const saveRound1 = async (w: World, id: string, expectedVersion: number, answers: Record<string, unknown> = {}, who = 'sam') =>
  w.call('submissions.saveAnswers', who, { params: { id }, body: { viewId: 'round1', answers: { ...ROUND1_COMPLETE, ...answers }, expectedVersion } });

const versionOf = async (w: World, id: string): Promise<number> => (await w.rt.deps.submissionReader.load(id))!.version;

/** The coordinator asks for more information, so the requester may edit round 1 again (stage moreInfo). */
async function askForMoreInfo(w: World, id: string): Promise<void> {
  const r = await w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'requestInfo', expectedVersion: await versionOf(w, id), reason: 'Which units would pilot this?', askedQuestionIds: ['basics.beneficiaries'] } });
  expect(r.status).toBe(200);
  await w.rt.queue.idle();
}

async function send(w: World, answers: Record<string, unknown> = {}): Promise<string> {
  const { id } = await create(w);
  const saved = await saveRound1(w, id, 1, answers);
  expect(saved.status).toBe(200);
  const sent = await w.call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: saved.body.version } });
  expect(sent.status).toBe(200);
  return id;
}

const jobsOf = async (w: World, id: string) => (await w.rt.table.query({ pk: `SUB#${id}`, skPrefix: 'AIJOB#' } as never)).items;
const entryOf = (w: World, id: string) => w.index.getEntry(requestCorpusKey('innovation'), id);
const indexJobs = async (w: World, id: string) => (await jobsOf(w, id)).filter((i) => (i as { task?: string }).task === 'indexRequest');

describe('Send queues one index job', () => {
  it('queues exactly one job for a definition with a requests corpus and writes a words-only entry (embed off: no embedding call)', async () => {
    const w = await world();
    const id = await send(w);
    await w.rt.queue.idle();
    const entry = (await entryOf(w, id))!;
    expect(entry).toBeTruthy();
    expect(entry.stage).toBe('triage');
    expect(entry.vector).toBeUndefined();
    expect(Object.keys(entry.terms).length).toBeGreaterThan(0);
    expect((w.embeddings as FakeEmbeddingClient).requests).toHaveLength(0);
    expect(await indexJobs(w, id)).toHaveLength(1);
  });

  it('queues none for a definition without a retrieval block, and writes nothing to the index', async () => {
    const w = await world({ retrieval: false });
    const id = await send(w);
    await w.rt.queue.idle();
    expect(await indexJobs(w, id)).toHaveLength(0);
    expect(await entryOf(w, id)).toBeNull();
    expect((await w.index.loadCorpus(requestCorpusKey('innovation'))).meta).toBeNull();
  });

  it('queues none when no retrieval wiring exists', async () => {
    const w = await world({ wired: false });
    const id = await send(w);
    await w.rt.queue.idle();
    expect(await indexJobs(w, id)).toHaveLength(0);
  });

  it('never indexes a draft: saving answers on a draft queues nothing', async () => {
    const w = await world();
    const { id } = await create(w);
    expect((await saveRound1(w, id, 1)).status).toBe(200);
    await w.rt.queue.idle();
    expect(await indexJobs(w, id)).toHaveLength(0);
    expect(await entryOf(w, id)).toBeNull();
  });

  it('writes no history event for indexing', async () => {
    const w = await world();
    const id = await send(w);
    await w.rt.queue.idle();
    const events = (await w.rt.deps.submissionReader.history(id, { staff: true })).items;
    expect(events.some((e) => /index|retriev/i.test(e.action))).toBe(false);
    expect(events.some((e) => e.action === 'ai.generated')).toBe(false);
  });

  it('does not expose the system job through the AI job API', async () => {
    const w = await world();
    const id = await send(w);
    await w.rt.queue.idle();
    const job = (await indexJobs(w, id))[0] as unknown as { id: string };
    const got = await w.call('ai.getJob', 'bea', { params: { id, jobId: job.id } });
    expect(got.status).toBe(404);
  });
});

describe('editing after Send', () => {
  it('an indexed field re-indexes; another field does not (hash unchanged, no new job)', async () => {
    const w = await world({ embed: true });
    const id = await send(w);
    await w.rt.queue.idle();
    const first = (await entryOf(w, id))!;
    expect(first.vector).toBeDefined();
    const fake = w.embeddings as FakeEmbeddingClient;
    expect(fake.requests).toHaveLength(1);
    await askForMoreInfo(w, id);
    const jobsBefore = (await indexJobs(w, id)).length;
    expect(fake.requests).toHaveLength(1); // the stage change refreshed the entry without a new vector

    // Not an indexed field: no new job and no embedding call.
    const other = await saveRound1(w, id, await versionOf(w, id), { 'basics.description': 'A different description of the same idea.' });
    expect(other.status).toBe(200);
    await w.rt.queue.idle();
    expect(await indexJobs(w, id)).toHaveLength(jobsBefore);
    expect(fake.requests).toHaveLength(1);

    // An indexed field: a new job, a new hash, a new vector.
    const edited = await saveRound1(w, id, other.body.version, { 'strat.problem': `Patients miss visits and nobody calls them ${TEXT_MARKER}.` });
    expect(edited.status).toBe(200);
    await w.rt.queue.idle();
    expect(await indexJobs(w, id)).toHaveLength(jobsBefore + 1);
    expect(fake.requests).toHaveLength(2);
    const second = (await entryOf(w, id))!;
    expect(second.fieldsHash).not.toBe(first.fieldsHash);
    expect(second.vectorHash).toBe(second.fieldsHash);
  });

  it('a repeat job on unchanged text keeps the vector and makes no embedding call', async () => {
    const w = await world({ embed: true });
    const id = await send(w);
    await w.rt.queue.idle();
    const fake = w.embeddings as FakeEmbeddingClient;
    const before = (await entryOf(w, id))!;
    // A stage change queues another job (it refreshes stage and domains); the text is unchanged, so the vector is kept.
    await askForMoreInfo(w, id);
    const after = (await entryOf(w, id))!;
    expect(after.stage).toBe('moreInfo');
    expect(after.vector).toEqual(before.vector);
    expect(fake.requests).toHaveLength(1);
  });

  it.each([
    ['another model (-small, 1,536)', 'text-embedding-3-small', 1536],
    ['the right model name at another size', EMBEDDING_MODEL, 1536],
  ])('a stored vector from %s is not kept: the entry is embedded again with the current model and size', async (_name, model, dims) => {
    const w = await world({ embed: true });
    const id = await send(w);
    await w.rt.queue.idle();
    const fake = w.embeddings as FakeEmbeddingClient;
    const key = requestCorpusKey('innovation');
    const current = (await entryOf(w, id))!;
    expect(current).toMatchObject({ vectorModel: EMBEDDING_MODEL, vectorDims: EMBEDDING_DIMENSIONS });
    // Replace the vector with an old one of the same text (same hash), as an index built before the model change would hold.
    await w.index.putEntry(key, { ...current, vector: new Float32Array(dims).fill(0.1), vectorModel: model, vectorDims: dims });
    expect(fake.requests).toHaveLength(1);
    await askForMoreInfo(w, id); // queues a refresh job over the same text
    const after = (await entryOf(w, id))!;
    expect(fake.requests).toHaveLength(2);
    expect(after).toMatchObject({ vectorModel: EMBEDDING_MODEL, vectorDims: EMBEDDING_DIMENSIONS });
    expect(after.vector!.length).toBe(EMBEDDING_DIMENSIONS);
  });

  it('a disqualified request stays indexed, with its stage', async () => {
    const w = await world();
    const id = await send(w);
    await w.rt.queue.idle();
    const t = await w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'disqualify', expectedVersion: await versionOf(w, id), reason: 'Out of scope for this process.' } });
    expect(t.status).toBe(200);
    await w.rt.queue.idle();
    expect((await entryOf(w, id))!.stage).toBe('disqualified');
  });
});

describe('embedding failure', () => {
  it('leaves a words-only entry, ends the job failed with the error code, and Send itself succeeds', async () => {
    const w = await world({ embed: true, failing: true });
    const id = await send(w); // send() asserts the 200 of Send
    await w.rt.queue.idle();
    const entry = (await entryOf(w, id))!;
    expect(entry).toBeTruthy();
    expect(entry.vector).toBeUndefined();
    expect(Object.keys(entry.terms).length).toBeGreaterThan(0);
    const jobs = (await indexJobs(w, id)) as unknown as { status: string; errorCode?: string }[];
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ status: 'failed', errorCode: 'unavailable' });
    expect((w.embeddings as FailingEmbeddings).calls).toBe(1);
    // Retry possible: the lock is released, so the next edit queues a new job.
    await askForMoreInfo(w, id); // a stage change queues a refresh job: the embedding is tried again and fails again
    const before = (await indexJobs(w, id)).length;
    expect((await saveRound1(w, id, await versionOf(w, id), { 'strat.problem': 'A changed problem statement for retry.' })).status).toBe(200);
    await w.rt.queue.idle();
    expect(await indexJobs(w, id)).toHaveLength(before + 1);
    expect((await entryOf(w, id))!.vector).toBeUndefined();
  });
});

describe('logs hold ids and counts only', () => {
  it('no request text reaches a log event', async () => {
    const w = await world({ embed: true });
    const id = await send(w, { 'strat.problem': `A problem with ${TEXT_MARKER} inside.` });
    await w.rt.queue.idle();
    const events = JSON.stringify(w.rt.logger.events);
    expect(events).not.toContain(TEXT_MARKER);
    expect(events).toContain('indexRequest');
    expect(events).not.toContain('Automated discharge reminders');
    void id;
  });
});

describe('rebuildIndex', () => {
  it('re-creates the entries of all sent requests of a type, skips drafts, drops stale entries, and is admin-only', async () => {
    const w = await world();
    const a = await send(w);
    const b = await send(w);
    const draft = (await create(w)).id;
    await w.rt.queue.idle();
    const key = requestCorpusKey('innovation');
    // Lose one entry, and add a stale one.
    await w.index.deleteEntry(key, a);
    await w.index.putEntry(key, { ...(await entryOf(w, b))!, id: 'GONE' });
    const deps = w.rt.deps;
    await expect(rebuildIndex(deps, PEOPLE['bea'], 'innovation')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(rebuildIndex(deps, undefined, 'innovation')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    const result = await rebuildIndex(deps, PEOPLE['ada'], 'innovation');
    expect(result).toMatchObject({ typeId: 'innovation', indexed: 2, wordsOnly: 0, removed: 1 });
    expect(await entryOf(w, a)).toBeTruthy();
    expect(await entryOf(w, b)).toBeTruthy();
    expect(await entryOf(w, draft)).toBeNull();
    expect(await w.index.getEntry(key, 'GONE')).toBeNull();
  });
});
