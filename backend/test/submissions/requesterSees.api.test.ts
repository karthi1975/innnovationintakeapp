// S20 (ARCH-all-screens ADR-S8, D-100): what a requester receives, on EVERY route, for a request that is full of staff material: an open
// flag, unchecked AI drafts, a kept check, a staff-only answer, an AI-added domain and governance notes. Every planted text starts with
// `HIDE-`, so a leak anywhere in a reply is found. Real routes over the in-memory table; made-up data; the AI is never called.
import { afterEach, describe, expect, it } from 'vitest';
import type { SubmissionListItem } from '@intake/shared/api/submissions';
import type { Definition } from '@intake/shared/definitions/types';
import type { AuthContext, SubmissionAggregate } from '@intake/shared/ports/models';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { ROUTE_MANIFEST } from '../../src/http/routes.manifest.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample, type ExampleKey } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { newId } from '../helpers/aggregates.ts';
import { apiFor, type CallOptions } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { ok, SpyTable } from '../workspace/world.ts';

const people: Record<string, AuthContext> = Object.fromEntries(PERSONAS.map((p) => [p.id, { ...p.auth, roles: [...p.auth.roles] }]));
const BEA = 'bea-lin';
const NOTES = 'HIDE-GOV-NOTES';
const QUOTE = 'the clinic keeps its own appointment list';
const AT = '2026-02-01T00:00:00.000Z';

/** The IT request with one more governance question, so a note of the governance form can be planted. */
const withNotes = (def: Definition): Definition => ({
  ...def,
  questions: [...def.questions, { ...def.questions.find((q) => q.id === 'gov.date')!, id: 'gov.notes', label: 'Notes', type: 'longText', required: false }],
  views: def.views.map((v) => (v.id === 'governanceDecision' ? { ...v, questionIds: [...v.questionIds, 'gov.notes'] } : v)),
});

async function makeWorld(table?: ItemTable) {
  const spy = new SpyTable(table ?? new MemoryItemTable());
  const rt = await buildTestDeps({ bootstrap: false, people, table: spy });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor' });
  const real = rt.deps.definitions;
  rt.deps.definitions = {
    getCatalogEntry: (t: string) => real.getCatalogEntry(t),
    listCatalog: () => real.listCatalog(),
    getPublished: async (t: string, v?: number) => {
      const def = await real.getPublished(t, v);
      return def && t === 'itRequest' ? withNotes(def) : def;
    },
  } as typeof real;
  const call = apiFor(rt.deps);
  const load = async (id: string): Promise<SubmissionAggregate> => (await rt.deps.submissionReader.load(id))!;
  const change = async (id: string, fn: (a: SubmissionAggregate) => SubmissionAggregate): Promise<void> => {
    const agg = await load(id);
    await rt.deps.submissionWriter.commit(fn(agg), agg.version, []);
  };
  const idOf = async (key: ExampleKey): Promise<string> => {
    const spec = frontDoorExample(key);
    return (await rt.deps.submissionReader.listByUser(people[spec.owner]!.oid, { limit: 100 })).items.find((i) => i.title === spec.title)!.id;
  };
  const step = async (id: string, who: string, transitionId: string, extra: object = {}) =>
    ok(await call('submissions.transition', who, { params: { id }, body: { transitionId, expectedVersion: (await load(id)).version, ...extra } }));
  const row = async (id: string, who: string): Promise<SubmissionListItem> =>
    (ok(await call('submissions.listMine', who)).body.items as SubmissionListItem[]).find((i) => i.id === id)!;
  const view = async (id: string, who: string) => ok(await call('submissions.get', who, { params: { id } })).body.view;
  const decide = async (id: string) => {
    ok(
      await call('submissions.saveAnswers', BEA, {
        params: { id },
        body: { viewId: 'governanceDecision', answers: { 'gov.decision': 'approved', 'gov.date': '2026-03-31' }, expectedVersion: (await load(id)).version },
      }),
    );
    await step(id, BEA, 'recordDecision');
  };
  return { rt, spy, call, load, change, idOf, step, row, view, decide };
}
type W = Awaited<ReturnType<typeof makeWorld>>;

/** Plants staff material on a request, through the same stores the staff routes write. */
async function plant(w: W, id: string): Promise<void> {
  await w.change(id, (a) => {
    const routing = a.extra['routing'] as { results: Record<string, unknown>[] };
    const results = routing.results.map((r) =>
      r['domain'] === 'data'
        ? {
            ...r,
            final: true,
            finalReason: 'HIDE-AI-FINAL-REASON',
            override: {
              routed: true,
              source: 'ai',
              reason: 'HIDE-AI-REASON',
              ai: {
                jobId: 'HIDE-JOB',
                criterionId: 'HIDE-CRITERION-ID',
                criterionText: 'HIDE-CRITERION',
                evidence: [{ quote: QUOTE, sourceQuestionId: 'strat.problem', sourceLabel: 'HIDE-SOURCE' }],
                inference: 'HIDE-AI-SENTENCE',
                confidence: 'HIDE-CONFIDENCE',
              },
            },
          }
        : r,
    );
    return {
      ...a,
      answers: { ...a.answers, 'gov.notes': NOTES },
      extra: {
        ...a.extra,
        answerMeta: { ...(a.extra['answerMeta'] as object), 'gov.notes': { pendingPublish: true } },
        routing: {
          ...routing,
          results,
          checkKept: [{ questionId: 'route.nonPublicData', phrase: 'HIDE-KEPT-PHRASE', answer: 'no', at: AT, raisedBy: 'ai', quote: 'HIDE-KEPT-QUOTE' }],
        },
        followUps: [{ id: 'fu.hide', label: 'HIDE-FOLLOW-UP', type: 'longText', status: 'approved', rationale: 'HIDE-RATIONALE' }],
        committeeSummary: { text: 'HIDE-SUMMARY-DRAFT' },
      },
      domainReviews: a.domainReviews.map((r) => ({
        ...r,
        ...(r.status === 'awaiting' ? { assignee: { oid: 'HIDE-OID', name: 'HIDE-ASSIGNEE', at: AT } } : {}),
        assessment: { score: 2, rationale: 'HIDE-SCORE-DRAFT', rubricId: 'x' },
      })),
    };
  });
  const base = { submissionId: id, jobId: 'JOBPLANTED', verified: true };
  await w.rt.deps.aiJobs!.createJob({
    id: 'JOBPLANTED',
    submissionId: id,
    task: 'committeeSummary',
    status: 'running',
    requestedBy: people[BEA]!.oid,
    createdAt: AT,
    inputText: 'HIDE-JOB-INPUT',
  });
  await w.rt.deps.aiSuggestions!.putMany([
    { ...base, id: 'JOBPLANTED-1', task: 'committeeSummary', payload: { text: 'HIDE-SUGGESTION-SUMMARY' } },
    { ...base, id: 'JOBPLANTED-2', task: 'followUps', payload: { label: 'HIDE-SUGGESTION-FOLLOW-UP' } },
    { ...base, id: 'JOBPLANTED-3', task: 'doorDraft', payload: { requirementId: 'architecture.questions', questionId: 'tech.techDebt', value: 'HIDE-SUGGESTION-DOOR' } },
    { ...base, id: 'JOBPLANTED-4', task: 'domainScore', payload: { domain: 'architecture', rationale: 'HIDE-SUGGESTION-SCORE' } },
  ]);
  await w.rt.deps.submissionWriter.appendEvent(id, {
    id: 'EV-HIDE',
    submissionId: id,
    typeId: 'itRequest',
    at: AT,
    actor: { oid: 'HIDE-EVENT-OID', name: 'HIDE-EVENT-ACTOR' },
    action: 'routing.aiChecked',
    reason: 'HIDE-EVENT-REASON',
    visibility: 'staff',
    detail: { x: 'HIDE-EVENT-DETAIL' },
  });
}

/** A staff answer to an Architecture question, one shared and one still being typed. IT request answers of a domain are for staff only. */
async function staffAnswer(w: W, id: string): Promise<void> {
  const who = 'reviewer-architecture';
  const def = (await w.rt.deps.definitions.getPublished('itRequest'))!;
  const free = def.views
    .find((v) => v.id === def.doorRequirements!.flatMap((r) => (r.id === 'architecture.questions' && r.kind === 'questions' ? [r.viewId] : []))[0])!
    .questionIds.filter((q) => def.questions.find((x) => x.id === q)?.type === 'longText');
  expect(free.length).toBeGreaterThanOrEqual(2);
  for (const [i, commit] of [
    [0, true],
    [1, false],
  ] as const) {
    const revs = ok(await w.call('doors.get', who, { params: { id } })).body.answerRevs;
    ok(
      await w.call('doors.saveAnswers', who, {
        params: { id },
        body: { requirementId: 'architecture.questions', answers: { [free[i]!]: `HIDE-STAFF-ANSWER-${i}` }, baseRevs: { [free[i]!]: revs[free[i]!] ?? 0 }, commit },
      }),
    );
  }
}

const raiseFlag = async (w: W, id: string) =>
  expect((await w.call('review.flag', 'reviewer-architecture', { params: { id, domain: 'architecture' }, body: { reason: 'HIDE-FLAG-REASON' } })).status).toBe(201);

const paramsFor = (id: string, ref: string): Record<string, string> => ({
  id,
  ref,
  typeId: 'itRequest',
  version: '1',
  stage: 'domainReview',
  domain: 'architecture',
  rid: 'architecture.questions',
  sid: 'JOBPLANTED-1',
  jobId: 'JOBPLANTED',
  aid: 'none',
  otherId: 'none',
  fid: 'fu.hide',
  n: '1',
  questionId: 'route.nonPublicData',
  sponsorId: 'none',
});

/** The bodies of the writes a requester can make. Every other write is sent `{}`; its refusal is searched too. */
const bodyFor = (id: string, routeId: string, version: number): unknown =>
  ({
    'submissions.create': { typeId: 'itRequest' },
    'submissions.saveAnswers': { viewId: 'round1', answers: { 'basics.title': 'Another title' }, expectedVersion: version },
    'submissions.transition': { transitionId: 'withdraw', expectedVersion: version },
    'attachments.start': { filename: 'a.pdf', contentType: 'application/pdf', size: 10 },
    'audit.exports': { scope: 'request', format: 'pdf', submissionId: id },
    'review.flag': { reason: 'x' },
    'doors.saveAnswers': { requirementId: 'architecture.questions', answers: { 'tech.techDebt': 'x' }, baseRevs: { 'tech.techDebt': 0 } },
  })[routeId] ?? {};

/** What a requester may read. A new route that answers a requester 2xx must be added here, so somebody looks at what it sends. */
const READS = [
  'ai.getJob',
  'ai.listSuggestions',
  'attachments.list',
  'doors.get',
  'me.get',
  'sponsors.list',
  'submissions.byReference',
  'submissions.get',
  'submissions.history',
  'submissions.listMine',
  'types.getDefinition',
  'types.list',
];
/** Words that name staff-only parts of the record. */
const STAFF_KEYS = ['"checkKept"', '"misrouteFlags"', '"flagged"', '"assigneeName":"HIDE', '"criterion', '"inference"', '"confidence"', '"rationale"'];

/** Calls every route in the manifest as the requester. Returns the routes that answered 2xx. */
async function sweep(w: W, id: string, who: string, allow: Record<string, string[]> = {}): Promise<string[]> {
  const good: string[] = [];
  const ref = (await w.load(id)).reference!;
  const all = paramsFor(id, ref);
  // Reads first, then writes, so nothing a write changes hides a leak from a read.
  for (const r of [...ROUTE_MANIFEST].sort((a, b) => Number(a.method !== 'GET') - Number(b.method !== 'GET'))) {
    const params = Object.fromEntries([...r.path.matchAll(/\{(\w+)\}/g)].map((m) => [m[1]!, all[m[1]!] ?? `missing-param-${m[1]}`]));
    expect(Object.values(params).join(), r.id).not.toContain('missing-param');
    const opts: CallOptions = { params, ...(r.method === 'GET' ? {} : { body: bodyFor(id, r.id, (await w.load(id)).version) }) };
    const res = await w.call(r.id, who, opts);
    expect(res.status, `${r.id}: ${JSON.stringify(res.body)}`).toBeLessThan(500);
    const text = JSON.stringify(res.body);
    const found = [...new Set(text.match(/HIDE-[A-Z0-9-]*/g) ?? [])].filter((x) => !(allow[r.id] ?? []).includes(x));
    // The ids this test itself put in the address are not a leak when an error message repeats them.
    expect(found, `${r.id} (${res.status}) leaks ${text.slice(0, 600)}`).toEqual([]);
    // The type's own definition names its AI settings; it holds nothing of a request.
    if (!r.id.startsWith('types.')) for (const k of STAFF_KEYS) expect(text, `${r.id} has ${k}`).not.toContain(k);
    if (res.status < 300) good.push(r.id);
  }
  return good.sort();
}

describe('nothing meant for staff reaches the requester, on every route', () => {
  it('with the IT domains: open flag, unchecked drafts, kept check, staff-only answers, an AI-added domain, notes', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E3');
    await staffAnswer(w, id);
    await plant(w, id);
    await raiseFlag(w, id);
    // The material is really there: the coordinator reads it.
    const staff = JSON.stringify([ok(await w.call('submissions.get', BEA, { params: { id } })).body, ok(await w.call('doors.get', BEA, { params: { id } })).body]);
    for (const t of ['HIDE-FLAG-REASON', 'HIDE-KEPT-PHRASE', 'HIDE-STAFF-ANSWER-0', 'HIDE-STAFF-ANSWER-1', 'HIDE-AI-SENTENCE', NOTES, 'HIDE-ASSIGNEE', 'HIDE-FOLLOW-UP'])
      expect(staff, t).toContain(t);

    const good = await sweep(w, id, 'jamie-doe');
    const reads = good.filter((r) => ROUTE_MANIFEST.find((m) => m.id === r)!.method === 'GET');
    expect(reads).toEqual(READS.filter((r) => reads.includes(r)));
    for (const must of [
      'submissions.get',
      'submissions.history',
      'submissions.listMine',
      'submissions.byReference',
      'doors.get',
      'ai.listSuggestions',
      'attachments.list',
      'me.get',
    ])
      expect(reads, must).toContain(must);
    // The PDF is made in the browser from `submissions.get`; the server only records that it was made.
    expect(good).toContain('audit.exports');

    // What they do read of the AI-added domain: the fixed words and their own quote.
    const v = await w.view(id, 'jamie-doe');
    expect(v.routing.find((r: { domain: string }) => r.domain === 'data')).toMatchObject({ reason: 'Added automatically by AI.', quotes: [QUOTE] });
    expect(v.domainReviews.every((r: { openedAt?: string }) => typeof r.openedAt === 'string')).toBe(true);
  });

  it('in governance, once decided (list and history), and after a reopen', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E7');
    const who = 'jamie-doe';
    await plant(w, id);
    ok(
      await w.call('submissions.saveAnswers', BEA, {
        params: { id },
        body: { viewId: 'governanceDecision', answers: { 'gov.decision': 'declined', 'gov.date': '2026-03-30' }, expectedVersion: (await w.load(id)).version },
      }),
    );
    await sweep(w, id, who);
    const held = JSON.stringify([await w.view(id, who), await w.row(id, who)]);
    for (const t of ['gov.', 'declined', 'Declined', '2026-03-30', '"decision"']) expect(held, t).not.toContain(t);

    await w.decide(id);
    // Today the whole recorded form is the requester's to read on the request itself (D-10). The list takes three fields of it.
    await sweep(w, id, who, { 'submissions.get': [NOTES] });
    await w.step(id, 'ada-park', 'reopen', { reason: 'New facts.' });
    await sweep(w, id, who);
    const after = JSON.stringify([await w.view(id, who), await w.row(id, who)]);
    for (const t of ['gov.', '"decision"', '"governanceBody"', 'Approved', '2026-03-31']) expect(after, t).not.toContain(t);
  });

  it('an answer to "more information" and marking a decision seen send nothing for staff either', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E6');
    await w.step(id, BEA, 'requestInfo', { reason: 'Which unit?', askedQuestionIds: ['basics.title'] });
    await w.change(id, (a) => ({
      ...a,
      extra: {
        ...a.extra,
        routing: { ...(a.extra['routing'] as object), checkKept: [{ questionId: 'route.usesAI', phrase: 'HIDE-KEPT-PHRASE', answer: 'no', at: AT }] },
        followUps: [{ id: 'fu.hide', label: 'HIDE-FOLLOW-UP', type: 'longText', status: 'approved' }],
      },
    }));
    expect((await w.row(id, 'jamie-doe')).questionCount).toBe(1);
    const saved = ok(
      await w.call('submissions.saveAnswers', 'jamie-doe', {
        params: { id },
        body: { viewId: 'infoResponse', answers: { 'info.response': 'The front desk.' }, expectedVersion: (await w.load(id)).version },
      }),
    );
    const sent = await w.step(id, 'jamie-doe', 'respondInfo');
    expect(JSON.stringify([saved.body, sent.body])).not.toContain('HIDE-');
    expect(await w.row(id, 'jamie-doe')).not.toHaveProperty('questionCount');
  });
});

describe('an open flag changes nothing for the requester', () => {
  it('byte for byte, on every read of the request', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E3');
    const ref = (await w.load(id)).reference!;
    const read = async (): Promise<string> => {
      const out: unknown[] = [];
      for (const r of ['submissions.get', 'submissions.history', 'submissions.listMine', 'submissions.byReference', 'doors.get', 'ai.listSuggestions', 'attachments.list'])
        out.push([r, ok(await w.call(r, 'jamie-doe', { params: { id, ref } })).body]);
      return JSON.stringify(out);
    };
    const before = await read();
    await raiseFlag(w, id);
    expect((await w.rt.deps.submissionReader.listMisrouteFlags(id)).some((f) => f.status === 'open')).toBe(true);
    expect(await read()).toBe(before);
  });
});

describe('the new fields of a row', () => {
  it('counts per state match what the request page shows', async () => {
    const w = await makeWorld();
    const row = await w.row(await w.idOf('E3'), 'jamie-doe');
    // Security signed, Architecture has answered some questions, the other two have not started.
    expect(row.progress).toEqual({ signedOff: 1, working: 1, waiting: 2, again: 0 });
    for (const k of ['questionCount', 'decision', 'governanceBody']) expect(row, k).not.toHaveProperty(k);
  });

  it('the body only in governance; the decision only once recorded; neither after a reopen; the new body the second time', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E4');
    const who = 'jamie-doe';
    const both = async () => ({ row: await w.row(id, who), view: await w.view(id, who) });
    let now = await both();
    for (const x of [now.row, now.view]) for (const k of ['governanceBody', 'decision']) expect(x).not.toHaveProperty(k);

    await w.step(id, BEA, 'toGovernance', { governanceBodyId: 'eac' });
    now = await both();
    expect([now.row.governanceBody, now.view.governanceBody]).toEqual(['EAC', 'EAC']);
    expect(now.row).not.toHaveProperty('decision');
    // The coordinator picks another body on the form and has not recorded anything: that is their typing (D-41).
    ok(
      await w.call('submissions.saveAnswers', BEA, {
        params: { id },
        body: { viewId: 'governanceDecision', answers: { 'gov.body': 'tisg', 'gov.decision': 'approved' }, expectedVersion: (await w.load(id)).version },
      }),
    );
    now = await both();
    expect([now.row.governanceBody, now.view.governanceBody]).toEqual(['EAC', 'EAC']);
    expect(now.row).not.toHaveProperty('decision');

    await w.decide(id);
    now = await both();
    expect(now.row.decision).toEqual({ outcome: 'Approved', body: 'TISG', on: '2026-03-31' });
    expect(now.view.decision.answers).toMatchObject({ 'gov.body': 'tisg', 'gov.decision': 'approved' });
    for (const x of [now.row, now.view]) expect(x).not.toHaveProperty('governanceBody');
    expect(now.row).not.toHaveProperty('progress');

    await w.step(id, 'ada-park', 'reopen', { reason: 'New facts.' });
    now = await both();
    for (const x of [now.row, now.view]) for (const k of ['governanceBody', 'decision']) expect(x).not.toHaveProperty(k);
  });
});

describe('what the list reads', () => {
  const only = async (w: W, stage: string, over: Partial<SubmissionAggregate>, from: ExampleKey, n: number): Promise<void> => {
    const { reference: _r, ...real } = await w.load(await w.idOf(from));
    void _r;
    for (let i = 0; i < n; i += 1)
      await w.rt.deps.submissionWriter.create(
        { ...real, id: newId(), title: `Made-up ${i}`, submitter: { ...real.submitter, oid: people['noor-haddad']!.oid }, stage, ...over },
        [],
      );
  };
  const reads = async (w: W) => {
    ok(await w.call('submissions.listMine', 'noor-haddad'));
    w.spy.reset();
    const r = ok(await w.call('submissions.listMine', 'noor-haddad'));
    return { items: r.body.items as SubmissionListItem[], own: [...w.spy.queries.map((q) => q.pk), ...w.spy.gets].filter((k) => k.startsWith('SUB#')).length };
  };

  it.each([
    ['draft', {}, 0],
    ['withdrawn', {}, 0],
    ['disqualified', {}, 0],
    ['triage', { domainReviews: [] }, 1],
    ['domainReview', {}, 3],
    ['governance', {}, 4],
    ['decided', {}, 2],
  ] as const)('%s: a row costs a fixed number of reads', async (stage, over, each) => {
    const w = await makeWorld();
    await only(w, stage, over as Partial<SubmissionAggregate>, 'E3', 3);
    const r = await reads(w);
    expect(r.items).toHaveLength(3);
    expect(r.own).toBe(3 * each);
  });

  const timed = (name: string, make: (() => Promise<{ table: ItemTable; dispose: () => Promise<void> }>) | undefined, limitMs: number): void => {
    let dispose: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await dispose?.();
      dispose = undefined;
    });
    it(`50 requests with the IT domains: ${name}`, async () => {
      const made = await make?.();
      dispose = made?.dispose;
      const w = await makeWorld(made?.table);
      await only(w, 'domainReview', {}, 'E3', 50);
      const t0 = performance.now();
      const { items } = await reads(w);
      const ms = Math.round((performance.now() - t0) / 2);
      process.stderr.write(`[listMine timing] ${name}: ${ms} ms for ${items.length} requests\n`);
      expect(items).toHaveLength(50);
      expect(items.every((i) => i.progress?.signedOff === 1)).toBe(true);
      expect(ms).toBeLessThan(limitMs);
    }, 120_000);
  };
  timed('in-memory table', undefined, 3_000);
  describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
    guardToDynamoLocal();
    timed('DynamoDB Local', freshDynamoTable, 5_000);
  });
});
