// IR-A19: retrieval when a door draft is requested (ARCH-ai-assistance 1.3, 2.4, 4.5, 5). Real use-cases over the in-memory table;
// the model is the scripted fake and no embedding client exists (words only). Nothing here calls the network.
import { describe, expect, it } from 'vitest';
import type { Definition } from '@intake/shared/definitions/types';
import type { AiJob, PastContext } from '@intake/shared/ports/ai';
import type { RequestIndexEntry, RetrievalIndexStore } from '@intake/shared/ports/index';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import type { DoorsOverview } from '@intake/shared/api/doors';
import { TableRetrievalIndex } from '../../src/adapters/table/repositories/TableRetrievalIndex.ts';
import { requestDoorDraft } from '../../src/usecases/ai/index.ts';
import { getDoors } from '../../src/usecases/doors/index.ts';
import { rebuildIndex } from '../../src/usecases/retrieval/index.ts';
import type { Thresholds } from '../../src/retrieval/thresholds.ts';
import { makeAggregate } from '../helpers/aggregates.ts';
import { PEOPLE_DOORS, TYPE_ID } from '../contracts/doors.world.ts';
import { Q, REQUIREMENT, doorDraftWorld } from './doorDraftWorld.ts';

const T: Thresholds = { tauWords: 0.2, tauMeaning: null };
const AT = '2026-01-05T09:00:00.000Z';
const IDX_PAST = 'PASTTEXT-c3d4';
const DOOR_PAST = 'SECDOOR-e5f6';
const LEGAL_DOOR_PAST = 'LEGALDOOR-0a1b';
const SIGN_PAST = 'SIGNNOTE-9z8y';
const LEGAL_SIGN = 'LEGALNOTE-7x6w';
const SPONSOR_PAST = 'SPONSORPAST-5v4u';
const SHARED = 'The tool reminds patients by text message the day before a visit';

const withRetrieval =
  (opts: { corpus?: boolean; task?: boolean; maxItems?: number } = {}) =>
  (d: Definition): void => {
    if (opts.corpus !== false) d.retrieval = { corpora: [{ id: 'requests', kind: 'requests', questionIds: ['basics.title', 'req.plain'], audience: 'staff' }] };
    d.questions = d.questions.map((q) => (q.id === 'gov.decision' ? { ...q, decisionOutcome: true as const } : q));
    if (opts.task !== false) for (const c of d.aiTasks) if (c.kind === 'doorDraft' && c.domains?.[0] === 'security') c.retrieval = { corpusId: 'requests', maxItems: opts.maxItems ?? 3 };
  };

type World = Awaited<ReturnType<typeof makeWorld>>;

async function makeWorld(opts: { wired?: boolean; mutate?: (d: Definition) => void; extraPast?: number; securityOnly?: boolean } = {}) {
  const w = await doorDraftWorld({ mutate: opts.mutate ?? withRetrieval(), answers: { 'req.plain': `${SHARED}.` } });
  const { rt } = w;
  const index = new TableRetrievalIndex<RequestIndexEntry>(rt.table);
  if (opts.wired !== false) rt.deps.retrieval = { index, embed: false };
  const owner = { oid: PEOPLE_DOORS['jamie']!.oid, name: 'Jamie', email: 'jamie@example.test' };
  const past = async (reference: string, domains: { domain: string; comment?: string }[], doors: Record<string, string>, over: Partial<SubmissionAggregate> = {}): Promise<string> => {
    const agg = makeAggregate({
      typeId: TYPE_ID,
      definitionVersion: 1,
      stage: 'decided',
      previousStage: 'governance',
      reference,
      submitter: owner,
      title: `Reminders ${reference}`,
      answers: { 'basics.title': `Reminders ${reference}`, 'req.plain': `${SHARED} ${IDX_PAST}.`, 'req.person': { displayName: `Sponsor ${SPONSOR_PAST}`, manual: true }, 'gov.decision': 'approved' } as never,
      domainReviews: domains.map((d) => ({ domain: d.domain, status: 'signedOff' as const, openedAt: AT, signedOffAt: AT, ...(d.comment ? { comment: d.comment } : {}) })),
      ...over,
    });
    await rt.deps.submissionWriter.create(agg, []);
    const at = '2026-01-06T09:00:00.000Z';
    const state = { answers: doors, answerMeta: {}, visibleAnswers: Object.fromEntries(Object.entries(doors).map(([k, value]) => [k, { value, publishedAt: at, by: 'Lena Fox' }])), answerRevs: {}, version: 0 };
    await rt.deps.doors.putAnswers(agg, { state: state as never, expectedVersion: 0 }, []);
    return agg.id;
  };
  // A: security and legal reviewed it. B: only legal did. Both read like the request.
  const a = await past('DT-2025-0001', [{ domain: 'security', comment: SIGN_PAST }, ...(opts.securityOnly ? [] : [{ domain: 'legal', comment: LEGAL_SIGN }])], { [Q.summary]: `Low risk ${DOOR_PAST}`, 'door.legal': `Contract ${LEGAL_DOOR_PAST}` });
  const b = await past('DT-2025-0002', [{ domain: 'legal', comment: LEGAL_SIGN }], { 'door.legal': `Contract ${LEGAL_DOOR_PAST}` });
  const more: string[] = [];
  for (let i = 0; i < (opts.extraPast ?? 0); i += 1) more.push(await past(`DT-2025-01${i}`, [{ domain: 'security' }], {}));
  // An unrelated request that security reviewed: never similar.
  await past('DT-2025-0099', [{ domain: 'security' }], {}, { title: 'Parking lights', answers: { 'basics.title': 'Parking lights', 'req.plain': 'Garage lighting sensors stay on all night.' } as never });
  if (opts.mutate === undefined || (await rt.deps.definitions.getPublished(TYPE_ID))?.retrieval) await rebuildIndex({ ...rt.deps, retrieval: rt.deps.retrieval ?? { index, embed: false } }, PEOPLE_DOORS['ada']!, TYPE_ID);

  // What the jobs were created with (the text a prompt will carry is on the job only until it ends).
  const created: AiJob[] = [];
  const realCreate = rt.deps.aiJobs.createJob.bind(rt.deps.aiJobs);
  rt.deps.aiJobs.createJob = async (job) => {
    created.push(structuredClone(job));
    return realCreate(job);
  };
  const ask = async (who: string, options: { thresholds?: Thresholds } = { thresholds: T }) => {
    const r = await requestDoorDraft(rt.deps, PEOPLE_DOORS[who]!, w.id, REQUIREMENT, options);
    await rt.queue.idle();
    const stored = (await rt.deps.aiJobs.getJob(w.id, r.jobId))!;
    return { jobId: r.jobId, queuedAs: created.find((j) => j.id === r.jobId)!, stored };
  };
  const overview = async (who: string): Promise<DoorsOverview> => getDoors(rt.deps, PEOPLE_DOORS[who]!, w.id);
  return { ...w, index, ids: { a, b, more }, ask, overview, created };
}

const pastOf = (j: AiJob): PastContext[] => j.pastContext ?? [];
const textOf = (p: PastContext[]): string => JSON.stringify(p);

describe('the context rule (ADR-A4): retrieval for staff of the domain, from that domain\'s reviewed past requests', () => {
  it('a Security analyst gets retrieval from the past request Security reviewed, not the one only Legal reviewed or the unrelated one', async () => {
    const w = await makeWorld();
    const { queuedAs, stored } = await w.ask('dana');
    expect(queuedAs.contextMode).toBe('retrieval');
    expect(queuedAs.contextReason).toBe('retrieval');
    expect(queuedAs.contextRefs).toEqual([w.ids.a]);
    expect(stored).toMatchObject({ status: 'succeeded', contextMode: 'retrieval', contextRefs: [w.ids.a] });
    expect(w.fake.requests).toHaveLength(1);
  });

  it('the coordinator asking gets the same domain-scoped list: Security\'s reviews only', async () => {
    const w = await makeWorld();
    const { queuedAs } = await w.ask('bea');
    expect(queuedAs.contextRefs).toEqual([w.ids.a]);
  });

  it('puts in the prompt context only this domain\'s parts: requester text, Security door answers, Security sign-off, the outcome; never Legal\'s answers or note, the sponsor, or a person field', async () => {
    const w = await makeWorld();
    const { queuedAs } = await w.ask('dana');
    const past = pastOf(queuedAs);
    expect(past).toHaveLength(1);
    expect(past[0]).toMatchObject({ requestId: w.ids.a, reference: 'DT-2025-0001', title: 'Reminders DT-2025-0001', outcome: 'Approved' });
    const all = textOf(past);
    expect(all).toContain(IDX_PAST);
    expect(all).toContain(DOOR_PAST);
    expect(all).toContain(SIGN_PAST);
    for (const never of [LEGAL_DOOR_PAST, LEGAL_SIGN, SPONSOR_PAST]) expect(all, never).not.toContain(never);
    const ids = past[0]!.sections.map((s) => s.id);
    expect(ids).toEqual(expect.arrayContaining(['req.plain', Q.summary, 'signOff']));
    expect(ids).not.toContain('req.person');
    expect(ids).not.toContain('door.legal');
    expect(past[0]!.sections.every((s) => typeof s.id === 'string' && typeof s.label === 'string' && typeof s.text === 'string')).toBe(true);
  });

  it('keeps the requester text of a past request within 2,000 characters', async () => {
    const w = await makeWorld();
    const long = `${SHARED} ${'word '.repeat(1000)}`;
    const id = w.ids.a;
    const agg = (await w.rt.deps.submissionReader.load(id))!;
    await w.rt.deps.submissionWriter.commit({ ...agg, answers: { ...agg.answers, 'req.plain': long } }, agg.version, []);
    const { queuedAs } = await w.ask('dana');
    const texts = pastOf(queuedAs)[0]?.sections.filter((s) => s.id === 'req.plain' || s.id === 'basics.title').reduce((n, s) => n + s.text.length, 0) ?? 0;
    expect(texts).toBeLessThanOrEqual(2000);
  });

  it('takes at most the task\'s maxItems, and never more than 3', async () => {
    const two = await makeWorld({ extraPast: 4, mutate: withRetrieval({ maxItems: 2 }) });
    // Many near-identical past requests make every shared word common (low IDF), so the gate is lowered here to keep them all candidates.
    const low = { thresholds: { tauWords: 0.001, tauMeaning: null } };
    expect((await two.ask('dana', low)).queuedAs.contextRefs).toHaveLength(2);
    const many = await makeWorld({ extraPast: 4, mutate: withRetrieval({ maxItems: 9 }) });
    expect((await many.ask('dana', low)).queuedAs.contextRefs).toHaveLength(3);
  });

  it('stores the refs on the job and on every suggestion, ids only; the text is gone from the job once it ends', async () => {
    const w = await makeWorld();
    const { stored } = await w.ask('dana');
    expect(stored.pastContext).toBeUndefined();
    expect(stored.inputText).toBeUndefined();
    expect(JSON.stringify(stored)).not.toContain(IDX_PAST);
    const sugs = await w.rt.deps.aiSuggestions.list(w.id);
    expect(sugs.length).toBeGreaterThan(0);
    for (const s of sugs) {
      expect(s.contextRefs).toEqual([w.ids.a]);
      expect(JSON.stringify(s)).not.toContain(IDX_PAST);
    }
  });

  it('a requester-triggered draft is direct inference and never touches the retrieval layer', async () => {
    const w = await makeWorld({
      mutate: (d) => {
        withRetrieval()(d);
        // The owner is Responsible for this door (as in the N7 tests): it is the only way a requester can ask.
        const r = d.doorRequirements!.find((x) => x.id === REQUIREMENT)!;
        r.settings = { ...r.settings, responsible: ['submitter', 'reviewer', 'ba'], submitterSees: 'statusAndContent' };
      },
    });
    const touched: string[] = [];
    const real = w.rt.deps.retrieval!.index;
    const spy = new Proxy(real, { get: (t, k, r) => (typeof (t as never)[k] === 'function' ? (...a: unknown[]) => (touched.push(String(k)), ((t as never)[k] as (...x: unknown[]) => unknown).apply(t, a)) : Reflect.get(t, k, r)) }) as RetrievalIndexStore<RequestIndexEntry>;
    w.rt.deps.retrieval = { index: spy, embed: false };
    const { queuedAs, stored } = await w.ask('sam');
    expect(queuedAs).toMatchObject({ contextMode: 'direct', contextReason: 'requesterTriggered' });
    expect(queuedAs.contextRefs).toBeUndefined();
    expect(queuedAs.pastContext).toBeUndefined();
    expect(stored.status).toBe('succeeded');
    expect(touched).toEqual([]);
  });
});

describe('retrieval unavailable: direct inference, the job still succeeds, and the reason is recorded', () => {
  const direct = async (w: World, reason: string, options?: { thresholds?: Thresholds }) => {
    const { queuedAs, stored } = await w.ask('dana', options);
    expect(queuedAs).toMatchObject({ contextMode: 'direct', contextReason: reason });
    expect(queuedAs.contextRefs).toBeUndefined();
    expect(queuedAs.pastContext).toBeUndefined();
    expect(stored.status).toBe('succeeded');
    expect(await w.rt.deps.aiSuggestions.list(w.id)).not.toHaveLength(0);
    expect(w.fake.requests).toHaveLength(1);
  };

  it('the retrieval layer is not wired', async () => direct(await makeWorld({ wired: false }), 'notSetUp'));
  it('the definition has no requests corpus', async () => direct(await makeWorld({ mutate: withRetrieval({ corpus: false }) }), 'notSetUp'));
  it('the door\'s task does not enable retrieval', async () => direct(await makeWorld({ mutate: withRetrieval({ task: false }) }), 'notEnabled'));
  it('the thresholds are not set', async () => direct(await makeWorld(), 'notTunedYet', { thresholds: { tauWords: null, tauMeaning: null } }));
  it('nothing passes the gate for this asker', async () => direct(await makeWorld(), 'noMatch', { thresholds: { tauWords: 5, tauMeaning: null } }));

  it('the index read fails', async () => {
    const w = await makeWorld();
    w.index.loadCorpus = async () => {
      throw new Error('table unavailable');
    };
    w.index.getMeta = async () => {
      throw new Error('table unavailable');
    };
    await direct(w, 'failed');
  });

  it('this request is not in the index yet', async () => {
    const w = await makeWorld();
    await w.index.deleteEntry(`REQ#${TYPE_ID}`, w.id);
    await direct(w, 'notIndexedYet');
  });

  it('the reason is words only: nothing of a request is in the job record', async () => {
    const w = await makeWorld({ wired: false });
    const { stored } = await w.ask('dana');
    expect(JSON.stringify(stored)).not.toContain(IDX_PAST);
  });
});

describe('the doors view returns, per reader, only the refs that reader may open now', () => {
  const refsFor = async (w: World, who: string) => (await w.overview(who)).requirements.find((r) => r.requirementId === REQUIREMENT)?.draftContext;

  it('the Security analyst and the coordinator see the ref as { id, reference, title, stageLabel, outcome }', async () => {
    const w = await makeWorld();
    await w.ask('dana');
    for (const who of ['dana', 'bea', 'dev']) {
      const ctx = await refsFor(w, who);
      expect(ctx, who).toMatchObject({ mode: 'retrieval', reason: 'retrieval' });
      expect(ctx!.refs, who).toEqual([{ id: w.ids.a, reference: 'DT-2025-0001', title: 'Reminders DT-2025-0001', stageLabel: 'Stage decided', outcome: 'Approved' }]);
    }
  });

  it('a reader who cannot open the past request does not see it, and nothing says one was left out', async () => {
    // Past request A was reviewed by Security alone: Legal's reviewer may read this request's doors but could never open A.
    const w = await makeWorld({ securityOnly: true });
    await w.ask('dana');
    const ctx = await refsFor(w, 'lena');
    expect(ctx).toMatchObject({ mode: 'retrieval' });
    expect(ctx!.refs).toEqual([]);
    expect(JSON.stringify(ctx)).not.toMatch(/count|omitted|hidden|DT-2025-0001/);
    // The ones who may open it still see it.
    expect((await refsFor(w, 'dana'))!.refs).toHaveLength(1);
    expect((await refsFor(w, 'bea'))!.refs).toHaveLength(1);
  });

  it('a past request that is no longer open to the reader disappears on the next read (live re-check, not the stored list)', async () => {
    const w = await makeWorld();
    await w.ask('dana');
    expect((await refsFor(w, 'dana'))!.refs).toHaveLength(1);
    const a = (await w.rt.deps.submissionReader.load(w.ids.a))!;
    // Back to a draft: not a candidate any more for anyone.
    await w.rt.deps.submissionWriter.commit({ ...a, stage: 'draft' }, a.version, []);
    expect((await refsFor(w, 'dana'))!.refs).toEqual([]);
    expect((await refsFor(w, 'bea'))!.refs).toEqual([]);
  });

  it('a direct-inference draft says so, with no refs; with no draft there is no draft context; the request\'s own requester never gets one', async () => {
    const w = await makeWorld({ wired: false });
    expect(await refsFor(w, 'dana')).toBeUndefined();
    await w.ask('dana');
    expect(await refsFor(w, 'dana')).toEqual({ mode: 'direct', reason: 'notSetUp', refs: [] });
    const own = await w.overview('sam');
    expect(JSON.stringify(own)).not.toContain('draftContext');
  });
});
