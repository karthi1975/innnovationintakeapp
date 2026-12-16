// IR-A8: the similar-requests read API and "Not similar" (ARCH-ai-assistance 2.3, 2.0.6, 5). In-memory table, fakes only:
// no network, no embedding or AI call. Thresholds are injected (the shipped ones are unset).
import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION, REQUEST_TYPE_CATALOG } from '@intake/shared/definitions/seed/index';
import type { Definition } from '@intake/shared/definitions/types';
import type { SimilarResponse } from '@intake/shared/api/retrieval';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, type RequestIndexEntry, type RetrievalIndexStore } from '@intake/shared/ports/index';
import type { DomainReview, SubmissionAggregate } from '@intake/shared/ports/models';
import { TableRetrievalIndex } from '../../src/adapters/table/repositories/TableRetrievalIndex.ts';
import { DomainError } from '../../src/http/domainError.ts';
import { bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { dismissSimilar, rebuildIndex, requestCorpusKey, similarRequests, type SimilarOptions, type SimilarScope } from '../../src/usecases/retrieval/index.ts';
import { apiFor, PEOPLE } from '../helpers/api.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import { buildTestDeps, type TestRuntime } from '../helpers/deps.ts';
import { fakeVector } from '../fakes/llm/FakeEmbeddingClient.ts';

const INDEXED = ['basics.title', 'strat.problem', 'basics.beneficiaries'];
// The outcome is the answer to the question the definition marks `decisionOutcome`; the stored Innovation definition has no mark, so the fixture adds it.
const withRetrieval = (def: Definition): Definition => ({ ...def, questions: def.questions.map((q) => (q.id === 'gov.decision' ? { ...q, decisionOutcome: true as const } : q)), retrieval: { corpora: [{ id: 'requests', kind: 'requests', questionIds: INDEXED, audience: 'staff' }] } });
const T = { tauWords: 0.2, tauMeaning: null }; // lowered from 0.3 when the indexed text became answers only (labels no longer add to the score)
const staff: SimilarScope = { kind: 'staff' };
const security: SimilarScope = { kind: 'domain', domain: 'security' };
const legal: SimilarScope = { kind: 'domain', domain: 'legal' };
const AT = '2026-01-05T09:00:00.000Z';

const review = (domain: string, over: Partial<DomainReview> = {}): DomainReview => ({ domain, status: 'awaiting', openedAt: AT, ...over });
const owner = (key: keyof typeof PEOPLE) => ({ oid: PEOPLE[key]!.oid, name: PEOPLE[key]!.name, email: PEOPLE[key]!.email });
const text = (title: string, problem: string, beneficiaries = 'Front desk staff and patients.') => ({ 'basics.title': title, 'strat.problem': problem, 'basics.beneficiaries': beneficiaries });

interface World {
  rt: TestRuntime;
  index: TableRetrievalIndex<RequestIndexEntry>;
  ids: { subject: string; p1: string; p2: string; p3: string };
}

async function world(opts: { wired?: boolean } = {}): Promise<World> {
  const rt = await buildTestDeps({ people: PEOPLE, bootstrap: false, testSponsor: true });
  const def = withRetrieval(INNOVATION_DEFINITION);
  await bootstrapDefinitions({ definitions: rt.definitions, store: rt.definitions }, { catalog: REQUEST_TYPE_CATALOG, definitions: { [def.typeId]: def } });
  const index = new TableRetrievalIndex<RequestIndexEntry>(rt.table);
  if (opts.wired !== false) rt.deps.retrieval = { index, embed: false };
  const make = async (over: Partial<SubmissionAggregate>): Promise<string> => {
    const agg = makeAggregate({ stageEnteredAt: AT, ...over });
    await rt.deps.submissionWriter.create(agg, []);
    return agg.id;
  };
  const subject = await make({
    stage: 'domainReview',
    previousStage: 'triage',
    reference: 'INN-2026-0010',
    submitter: owner('sam'),
    title: 'Badge printers for the urgent care front desk',
    answers: text('Badge printers for the urgent care front desk', 'Front desk staff wait for badge printers every morning.'),
    domainReviews: [review('security')],
  });
  const p1 = await make({
    stage: 'decided',
    previousStage: 'governance',
    reference: 'INN-2025-0001',
    submitter: owner('jamie'),
    title: 'Badge printers for the clinic front desk',
    answers: { ...text('Badge printers for the clinic front desk', 'Front desk staff wait for badge printers each shift.'), 'gov.decision': 'approved' },
    domainReviews: [review('security', { status: 'signedOff', comment: 'Fine with the usual controls.', signedOffAt: AT })],
  });
  const p2 = await make({
    stage: 'decided',
    previousStage: 'governance',
    reference: 'INN-2025-0002',
    submitter: owner('jamie'),
    title: 'Badge printers at the registration desk',
    answers: { ...text('Badge printers at the registration desk', 'Registration staff queue for badge printers.'), 'gov.decision': 'deferred' },
    domainReviews: [review('legal', { status: 'signedOff', comment: 'Contract review needed.', signedOffAt: AT })],
  });
  const p3 = await make({
    stage: 'decided',
    previousStage: 'governance',
    reference: 'INN-2025-0003',
    submitter: owner('jamie'),
    title: 'Lighting sensors for a parking garage',
    answers: { ...text('Lighting sensors for a parking garage', 'The garage lights stay on all night.', 'Drivers who park after dark.'), 'gov.decision': 'approved' },
    domainReviews: [review('security', { status: 'signedOff', signedOffAt: AT })],
  });
  await rebuildIndex({ ...rt.deps, retrieval: rt.deps.retrieval ?? { index, embed: false } }, PEOPLE.ada, 'innovation');
  return { rt, index, ids: { subject, p1, p2, p3 } };
}

const list = (w: World, who: keyof typeof PEOPLE, scope: SimilarScope, opts: SimilarOptions = { thresholds: T }) => similarRequests(w.rt.deps, PEOPLE[who]!, w.ids.subject, scope, opts);
const code = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof DomainError ? e.code : 'other';
  }
};
const refsOf = (r: SimilarResponse) => r.items.map((i) => i.reference);

describe('who gets what (ARCH section 5)', () => {
  it('a requester gets 403 on their own request and on another one, and no list', async () => {
    const w = await world();
    expect(await code(list(w, 'sam', staff))).toBe('FORBIDDEN');
    expect(await code(list(w, 'sam', security))).toBe('FORBIDDEN');
    expect(await code(list(w, 'jamie', staff))).toBe('FORBIDDEN');
  });

  it('the coordinator sees matches with reference, title, stage label, outcome, how it matched and why', async () => {
    const w = await world();
    const r = await list(w, 'bea', staff);
    expect(r.state).toBe('ok');
    expect(refsOf(r)).toEqual(['INN-2025-0001', 'INN-2025-0002']);
    const first = r.items[0]!;
    expect(first).toMatchObject({ id: w.ids.p1, title: 'Badge printers for the clinic front desk', stageLabel: 'Decided', outcome: 'Approved', matchedBy: 'words' });
    expect(first.explanation.kind).toBe('phrases');
    expect(JSON.stringify(first.explanation)).toContain('badge printers');
    expect(first.domainSignOff).toBeUndefined();
    expect(r.items[1]!.outcome).toBe('Deferred');
    // The unrelated request never shows, and a stage id is never shown.
    expect(JSON.stringify(r)).not.toContain('Lighting sensors');
    expect(r.items.every((i) => i.stageLabel !== 'decided')).toBe(true);
  });

  it('an ok answer has no reason key at all (not null), through the route as well', async () => {
    const w = await world();
    const r = await list(w, 'bea', staff);
    expect(r.state).toBe('ok');
    expect(Object.keys(r)).not.toContain('reason');
    const viaRoute = await apiFor(w.rt.deps)('similar.list', 'bea', { params: { id: w.ids.subject } });
    expect(viaRoute.status).toBe(200);
    expect(JSON.parse(JSON.stringify(viaRoute.body))).not.toHaveProperty('reason');
  });

  it('an admin sees the coordinator list too', async () => {
    const w = await world();
    expect(refsOf(await list(w, 'ada', staff))).toEqual(['INN-2025-0001', 'INN-2025-0002']);
  });

  it('a domain reviewer sees only candidates their domain reviewed, with that domain\'s sign-off, and is refused the coordinator list', async () => {
    const w = await world();
    const r = await list(w, 'dana', security);
    expect(refsOf(r)).toEqual(['INN-2025-0001']);
    expect(r.items[0]!.domainSignOff).toEqual({ domain: 'security', status: 'signedOff', comment: 'Fine with the usual controls.' });
    expect(JSON.stringify(r)).not.toContain('Contract review needed');
    expect(await code(list(w, 'dana', staff))).toBe('FORBIDDEN');
  });

  it('a reviewer of another domain gets 403 (the request is not routed to them), also with their own domain named', async () => {
    const w = await world();
    expect(await code(list(w, 'lena', legal))).toBe('FORBIDDEN');
    expect(await code(list(w, 'lena', security))).toBe('FORBIDDEN');
    expect(await code(list(w, 'lena', staff))).toBe('FORBIDDEN');
  });

  it('the coordinator may open any domain\'s view', async () => {
    const w = await world();
    expect(refsOf(await list(w, 'bea', legal))).toEqual(['INN-2025-0002']);
  });

  it('a domain the type does not have is 404 for staff', async () => {
    const w = await world();
    expect(await code(list(w, 'bea', { kind: 'domain', domain: 'nonesuch' }))).toBe('NOT_FOUND');
  });

  it('a request that does not exist is 404, and an unreadable one answers as GET submission does', async () => {
    const w = await world();
    expect(await code(similarRequests(w.rt.deps, PEOPLE.bea!, 'MISSING', staff, { thresholds: T }))).toBe('NOT_FOUND');
    const call = apiFor(w.rt.deps);
    for (const who of ['jamie', 'lena', 'sam'] as const) {
      const read = await call('submissions.get', who, { params: { id: w.ids.subject } });
      const sim = await call('similar.list', who, { params: { id: w.ids.subject } });
      expect(sim.status, who).toBe(read.status === 200 ? 403 : read.status);
      if (read.status !== 200) expect(sim.body.error.code).toBe(read.body.error.code);
    }
  });
});

describe('no hidden count, and the live re-check', () => {
  it('the answer has the same shape whether or not candidates were left out, and carries no count or score', async () => {
    const w = await world();
    const a = await list(w, 'dana', security);
    const b = await list(w, 'bea', staff);
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
    const all = JSON.stringify([a, b]);
    expect(all).not.toMatch(/count|total|score|cosine|wordRatio|"rank"/i);
    for (const item of [...a.items, ...b.items]) expect(Object.keys(item).sort()).not.toContain('score');
  });

  it('an index entry that still lists a removed review is dropped by the live check', async () => {
    const w = await world();
    // Legal's review of P2 was removed after indexing: it is closed and the routing no longer names legal.
    const agg = (await w.rt.deps.submissionReader.load(w.ids.p2))!;
    const loaded = await w.rt.deps.submissionReader.load(w.ids.p2);
    expect(loaded).toBeTruthy();
    void agg;
    const key = requestCorpusKey('innovation');
    const entry = (await w.index.getEntry(key, w.ids.p2))!;
    await w.index.putEntry(key, { ...entry, access: { domains: ['security', 'legal'] } }); // stale: claims security reviewed it
    expect(refsOf(await list(w, 'dana', security))).toEqual(['INN-2025-0001']);
  });

  it('a candidate that is gone from the table is dropped silently', async () => {
    const w = await world();
    const key = requestCorpusKey('innovation');
    const entry = (await w.index.getEntry(key, w.ids.p1))!;
    await w.index.putEntry(key, { ...entry, id: 'GHOST0000000000000000000001' });
    const r = await list(w, 'bea', staff);
    expect(r.items.some((i) => i.id === 'GHOST0000000000000000000001')).toBe(false);
  });
});

describe('not available is an answer, not an error', () => {
  it('without retrieval wiring: 200, an empty list, reason notSetUp', async () => {
    const w = await world({ wired: false });
    const r = await list(w, 'bea', staff);
    expect(r).toEqual({ state: 'notAvailable', reason: 'notSetUp', rankedBy: 'words', items: [], dismissed: [] });
  });

  it('with unset thresholds: empty list and reason notTunedYet; the route answers 200 whatever the shipped values are', async () => {
    const w = await world();
    const r = await similarRequests(w.rt.deps, PEOPLE.bea!, w.ids.subject, staff, { thresholds: { tauWords: null, tauMeaning: null } });
    expect(r).toEqual({ state: 'notAvailable', reason: 'notTunedYet', rankedBy: 'words', items: [], dismissed: [] });
    const viaRoute = await apiFor(w.rt.deps)('similar.list', 'bea', { params: { id: w.ids.subject } });
    expect(viaRoute.status).toBe(200);
    expect(['ok', 'notAvailable']).toContain(viaRoute.body.state);
  });

  it('a request that is not indexed yet: reason notIndexedYet', async () => {
    const w = await world();
    await w.index.deleteEntry(requestCorpusKey('innovation'), w.ids.subject);
    expect(await list(w, 'bea', staff)).toMatchObject({ state: 'notAvailable', reason: 'notIndexedYet', items: [] });
  });

  it('a lookup past its budget answers unavailable (timeout), and a failing store answers unavailable (failed)', async () => {
    const w = await world();
    const hang: RetrievalIndexStore<RequestIndexEntry> = { ...w.index, getEntry: (k, id) => w.index.getEntry(k, id), getMeta: () => new Promise(() => undefined), loadCorpus: () => new Promise(() => undefined), putEntry: () => Promise.resolve(), deleteEntry: () => Promise.resolve() };
    const slow = { ...w.rt.deps, retrieval: { index: hang, embed: false } };
    expect(await similarRequests(slow, PEOPLE.bea!, w.ids.subject, staff, { thresholds: T, budgetMs: 30 })).toMatchObject({ state: 'unavailable', reason: 'timeout', items: [] });
    const broken = { ...w.rt.deps, retrieval: { index: { ...hang, getMeta: () => Promise.reject(new Error('boom')) }, embed: false } };
    expect(await similarRequests(broken, PEOPLE.bea!, w.ids.subject, staff, { thresholds: T })).toMatchObject({ state: 'unavailable', reason: 'failed', items: [] });
  });
});

describe('"Not similar"', () => {
  it('hides a pair for the coordinator list only, lists it under dismissed, and undoes', async () => {
    const w = await world();
    const bea = PEOPLE.bea!;
    expect(await dismissSimilar(w.rt.deps, bea, w.ids.subject, w.ids.p1, undefined)).toEqual({ otherId: w.ids.p1, hidden: true });
    const after = await list(w, 'bea', staff);
    expect(refsOf(after)).toEqual(['INN-2025-0002']);
    expect(after.dismissed).toEqual([expect.objectContaining({ id: w.ids.p1, reference: 'INN-2025-0001', title: 'Badge printers for the clinic front desk', stageLabel: 'Decided', outcome: 'Approved' })]);
    // The domain list has its own marks.
    expect(refsOf(await list(w, 'dana', security))).toEqual(['INN-2025-0001']);
    expect((await list(w, 'dana', security)).dismissed).toEqual([]);
    expect(await dismissSimilar(w.rt.deps, bea, w.ids.subject, w.ids.p1, undefined, true)).toEqual({ otherId: w.ids.p1, hidden: false });
    const back = await list(w, 'bea', staff);
    expect(refsOf(back)).toEqual(['INN-2025-0001', 'INN-2025-0002']);
    expect(back.dismissed).toEqual([]);
  });

  it('a domain reviewer hides for their domain, and it is idempotent', async () => {
    const w = await world();
    const dana = PEOPLE.dana!;
    await dismissSimilar(w.rt.deps, dana, w.ids.subject, w.ids.p1, 'security');
    await dismissSimilar(w.rt.deps, dana, w.ids.subject, w.ids.p1, 'security');
    expect((await list(w, 'dana', security)).items).toEqual([]);
    expect((await list(w, 'dana', security)).dismissed).toHaveLength(1);
    expect(refsOf(await list(w, 'bea', staff))).toContain('INN-2025-0001');
  });

  it('is refused for a requester, a reviewer of another domain, and a reviewer without a domain', async () => {
    const w = await world();
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.sam!, w.ids.subject, w.ids.p1, undefined))).toBe('FORBIDDEN');
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.jamie!, w.ids.subject, w.ids.p1, undefined))).toBe('FORBIDDEN');
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.lena!, w.ids.subject, w.ids.p1, 'legal'))).toBe('FORBIDDEN');
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.dana!, w.ids.subject, w.ids.p1, undefined))).toBe('FORBIDDEN');
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.dana!, w.ids.subject, w.ids.p1, 'legal'))).toBe('FORBIDDEN');
  });

  it('a draft is never a candidate: marking one answers as a missing request', async () => {
    const w = await world();
    const draft = makeAggregate({ stage: 'draft', stageEnteredAt: AT, submitter: owner('sam'), title: 'A draft', answers: text('A draft', 'Badge printers.') });
    await w.rt.deps.submissionWriter.create(draft, []);
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.bea!, w.ids.subject, draft.id, undefined))).toBe('NOT_FOUND');
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.bea!, w.ids.subject, draft.id, undefined, true))).toBe('NOT_FOUND');
  });

  it('cannot mark a request the reader may not open in that list, itself, or a missing one', async () => {
    const w = await world();
    // P2 was reviewed by legal only: security's reviewer gets "not found", exactly like a missing request.
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.dana!, w.ids.subject, w.ids.p2, 'security'))).toBe('NOT_FOUND');
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.bea!, w.ids.subject, w.ids.subject, undefined))).toBe('NOT_FOUND');
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.bea!, w.ids.subject, 'MISSING', undefined))).toBe('NOT_FOUND');
  });

  it('answers 422 where similar search is not set up', async () => {
    const w = await world({ wired: false });
    expect(await code(dismissSimilar(w.rt.deps, PEOPLE.bea!, w.ids.subject, w.ids.p1, undefined))).toBe('UNPROCESSABLE');
  });

  it('works through the routes, and stores ids only', async () => {
    const w = await world();
    const call = apiFor(w.rt.deps);
    const body = { domain: 'security' };
    const r = await call('similar.notSimilar', 'dana', { params: { id: w.ids.subject, otherId: w.ids.p1 }, body });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ otherId: w.ids.p1, hidden: true });
    expect((await call('similar.notSimilar', 'sam', { params: { id: w.ids.subject, otherId: w.ids.p1 } })).status).toBe(403);
    expect((await call('similar.notSimilar', undefined, { params: { id: w.ids.subject, otherId: w.ids.p1 } })).status).toBe(401);
    expect((await call('similar.undoNotSimilar', 'dana', { params: { id: w.ids.subject, otherId: w.ids.p1 }, body })).body.hidden).toBe(false);
    const items = (await w.rt.table.query({ pk: `SUB#${w.ids.subject}`, sk: { beginsWith: 'SIMNOT#' } })).items;
    expect(items).toEqual([]);
    await call('similar.notSimilar', 'dana', { params: { id: w.ids.subject, otherId: w.ids.p1 }, body });
    const [mark] = (await w.rt.table.query({ pk: `SUB#${w.ids.subject}`, sk: { beginsWith: 'SIMNOT#' } })).items;
    expect(Object.keys(mark!).sort()).toEqual(['at', 'audience', 'byOid', 'entity', 'otherId', 'pk', 'sk']);
    expect(mark).toMatchObject({ audience: 'domain:security', byOid: PEOPLE.dana!.oid, otherId: w.ids.p1 });
  });
});

describe('the corpus cache', () => {
  it('reads the entries once while META.version is unchanged, and again after a write', async () => {
    const w = await world();
    let loads = 0;
    const counting: RetrievalIndexStore<RequestIndexEntry> & Record<string, unknown> = Object.create(w.index);
    counting.loadCorpus = (k: string) => {
      loads += 1;
      return w.index.loadCorpus(k);
    };
    const deps = { ...w.rt.deps, retrieval: { index: counting as unknown as RetrievalIndexStore<RequestIndexEntry>, embed: false } };
    await similarRequests(deps, PEOPLE.bea!, w.ids.subject, staff, { thresholds: T });
    await similarRequests(deps, PEOPLE.bea!, w.ids.subject, staff, { thresholds: T });
    expect(loads).toBe(1);
    const entry = (await w.index.getEntry(requestCorpusKey('innovation'), w.ids.p3))!;
    await w.index.putEntry(requestCorpusKey('innovation'), entry);
    await similarRequests(deps, PEOPLE.bea!, w.ids.subject, staff, { thresholds: T });
    expect(loads).toBe(2);
  });
});

describe('performance with 2,000 fake entries (in-memory table; DynamoDB Local was not used)', () => {
  it('cold and warm timings stay inside ARCH 2.0.4 (cold <= 2 s, warm <= 300 ms)', async () => {
    const w = await world();
    const key = requestCorpusKey('innovation');
    const vocab = Array.from({ length: 600 }, (_, i) => `term${i.toString(36)}x`);
    let seed = 7;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const subjectEntry = (await w.index.getEntry(key, w.ids.subject))!;
    await w.index.putEntry(key, { ...subjectEntry, vector: fakeVector('badge printers front desk'), vectorModel: EMBEDDING_MODEL, vectorDims: EMBEDDING_DIMENSIONS, vectorHash: 'h' });
    for (let i = 0; i < 2000; i += 1) {
      const terms: Record<string, number> = {};
      for (let j = 0; j < 150; j += 1) terms[vocab[Math.floor(rand() * vocab.length)]!] = 1 + Math.floor(rand() * 3);
      if (i % 3 === 0) terms['badg'] = 2;
      const v = new Float32Array(EMBEDDING_DIMENSIONS);
      for (let k = 0; k < v.length; k += 1) v[k] = rand() - 0.5;
      await w.index.putEntry(key, { id: `FAKE${i.toString().padStart(22, '0')}`, reference: `INN-9-${i}`, terms, length: 300, fieldsHash: 'x', vector: v, vectorModel: EMBEDDING_MODEL, vectorDims: EMBEDDING_DIMENSIONS, vectorHash: 'x', access: { domains: i % 2 === 0 ? ['security'] : ['legal'] }, stage: 'decided', submittedAt: AT, indexedAt: AT, submissionVersion: 1 });
    }
    // A fresh store object over the same table: its cache is empty (cold). The meaning gate is high enough that few pass; the word gate is low.
    const timed = async (index: TableRetrievalIndex<RequestIndexEntry>): Promise<number> => {
      const deps = { ...w.rt.deps, retrieval: { index, embed: false } };
      const t0 = performance.now();
      const r = await similarRequests(deps, PEOPLE.bea!, w.ids.subject, staff, { thresholds: { tauWords: 0.05, tauMeaning: 0.9 } });
      expect(r.state).toBe('ok');
      return performance.now() - t0;
    };
    const fresh = new TableRetrievalIndex<RequestIndexEntry>(w.rt.table);
    const cold = await timed(fresh);
    const warm: number[] = [];
    for (let i = 0; i < 5; i += 1) warm.push(await timed(fresh));
    warm.sort((a, b) => a - b);
    process.stderr.write(`IR-A8 timings, 2002 entries, in-memory table: cold ${cold.toFixed(0)} ms, warm median ${warm[2]!.toFixed(0)} ms, warm max ${warm[4]!.toFixed(0)} ms\n`);
    expect(cold).toBeLessThan(2000);
    expect(warm[2]!).toBeLessThan(300);
  }, 120_000);
});
