// S20 (ARCH-all-screens ADR-S8, D-100): what a requester receives, on EVERY route, for a request that is full of staff material: an open
// flag, unchecked AI drafts, a kept check, a staff-only answer, an AI-added domain and governance notes. Every planted text starts with
// `HIDE-`, so a leak anywhere in a reply is found. Real routes over the in-memory table; made-up data; the AI is never called.
import { afterEach, describe, expect, it } from 'vitest';
import type { MySubmissionsResponse, SubmissionListItem } from '@intake/shared/api/submissions';
import type { Definition } from '@intake/shared/definitions/types';
import type { AuthContext, SubmissionAggregate } from '@intake/shared/ports/models';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { ROUTE_MANIFEST } from '../../src/http/routes.manifest.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { frontDoorExample, type ExampleKey } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { listMine } from '../../src/usecases/submissions/index.ts';
import { newId } from '../helpers/aggregates.ts';
import { apiFor, type CallOptions } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { inReview, makeReviewWorld, signAll, signOff } from '../review/world.ts';
import { ok, SpyTable, submitRequest, transition, versionOf } from '../workspace/world.ts';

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
async function sweep(w: Pick<W, 'call' | 'load'>, id: string, who: string, allow: Record<string, string[]> = {}, over: Record<string, string> = {}): Promise<string[]> {
  const good: string[] = [];
  const ref = (await w.load(id)).reference!;
  const all = { ...paramsFor(id, ref), ...over };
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
    expect(await w.row(id, 'jamie-doe')).toMatchObject({ questionCount: 1, askedBy: 'Bea Lin' });
    expect((await w.view(id, 'jamie-doe')).infoRequest.askedBy).toBe('Bea Lin');
    const saved = ok(
      await w.call('submissions.saveAnswers', 'jamie-doe', {
        params: { id },
        body: { viewId: 'infoResponse', answers: { 'info.response': 'The front desk.' }, expectedVersion: (await w.load(id)).version },
      }),
    );
    const sent = await w.step(id, 'jamie-doe', 'respondInfo');
    expect(JSON.stringify([saved.body, sent.body])).not.toContain('HIDE-');
    // After the reply the page still shows who asked, with the reply; the row says nothing of it.
    for (const k of ['questionCount', 'askedBy']) expect(await w.row(id, 'jamie-doe'), k).not.toHaveProperty(k);
  });
});

describe('material of an earlier round, a withdrawn sign-off and a removed domain', () => {
  it("an older type: the analyst's second and third round answers that are not shared", async () => {
    const w = await makeReviewWorld();
    const load = async (id: string) => (await w.rt.deps.submissionReader.load(id))!;
    const id = await inReview(w);
    const agg = await load(id);
    const free = (viewId: string) => w.def.views.find((v) => v.id === viewId)!.questionIds.filter((q) => w.def.questions.find((x) => x.id === q)?.type === 'longText')[0]!;
    // One typed over a shared answer and one never shared: both are the analyst's own until they publish them (D-41).
    const [second, third] = [free('round2') ?? free('round3'), free('round3')];
    expect(second).not.toBe(third);
    const visible = { ...(agg.extra['visibleAnswers'] as Record<string, unknown>) };
    delete visible[second];
    const meta = { ...(agg.extra['answerMeta'] as object), [second]: { pendingPublish: true }, [third]: { pendingPublish: true } };
    await w.rt.deps.submissionWriter.commit(
      {
        ...agg,
        answers: { ...agg.answers, [second]: 'HIDE-ROUND-2', [third]: 'HIDE-ROUND-3', 'fact.unknown': 'HIDE-FACT' },
        extra: { ...agg.extra, visibleAnswers: visible, answerMeta: meta },
      },
      agg.version,
      [],
    );
    expect(JSON.stringify(ok(await w.call('submissions.get', 'bea', { params: { id } })).body)).toContain('HIDE-ROUND-3');
    const good = await sweep({ call: w.call, load }, id, 'sam', {}, { typeId: 'innovation', domain: 'security', rid: 'none' });
    for (const must of ['submissions.get', 'submissions.history', 'submissions.listMine']) expect(good, must).toContain(must);
  });

  it('a withdrawn sign-off: its comment is gone, through the real route and when one is left on the record', async () => {
    const w = await makeReviewWorld();
    const load = async (id: string) => (await w.rt.deps.submissionReader.load(id))!;
    const id = await inReview(w);
    ok(await signOff(w, id, 'security', 'dana', 'HIDE-WITHDRAWN-COMMENT'));
    // While it stands the comment is the requester's to read (D-10).
    expect(JSON.stringify(ok(await w.call('submissions.get', 'sam', { params: { id } })).body)).toContain('HIDE-WITHDRAWN-COMMENT');
    const version = (await load(id)).domainReviews.find((r) => r.domain === 'security')!.version;
    ok(await w.call('review.withdraw', 'dana', { params: { id, domain: 'security' }, body: { reason: 'Look again.', expectedVersion: version } }));
    await sweep({ call: w.call, load }, id, 'sam', {}, { typeId: 'innovation', domain: 'security', rid: 'none' });
    const agg = await load(id);
    await w.rt.deps.submissionWriter.commit(
      { ...agg, domainReviews: agg.domainReviews.map((r) => (r.domain === 'security' ? { ...r, comment: 'HIDE-LEFT-COMMENT', signedOffBy: 'HIDE-LEFT-NAME' } : r)) },
      agg.version,
      [],
    );
    await sweep({ call: w.call, load }, id, 'sam', {}, { typeId: 'innovation', domain: 'security', rid: 'none' });
  });

  it('a removed domain: its review, its reviewer and its comment', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E3');
    await w.change(id, (a) => {
      const routing = a.extra['routing'] as { results: Record<string, unknown>[] };
      return {
        ...a,
        extra: { ...a.extra, routing: { ...routing, results: routing.results.map((r) => (r['domain'] === 'security' ? { ...r, final: false } : r)) } },
        domainReviews: a.domainReviews.map((r) => (r.domain === 'security' ? { ...r, comment: 'HIDE-REMOVED-COMMENT', signedOffBy: 'HIDE-REMOVED-REVIEWER', closedAt: AT } : r)),
      };
    });
    await sweep(w, id, 'jamie-doe');
    expect((await w.view(id, 'jamie-doe')).domainReviews.map((r: { domain: string }) => r.domain)).not.toContain('security');
    expect((await w.row(id, 'jamie-doe')).progress).toEqual({ signedOff: 0, working: 1, waiting: 2, again: 0 });
  });
});

describe('another requester', () => {
  it('gets no id, reference, title or text of this request, on every GET route', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E3');
    await staffAnswer(w, id);
    await plant(w, id);
    await raiseFlag(w, id);
    const agg = await w.load(id);
    const texts = Object.values(agg.answers).filter((a): a is string => typeof a === 'string' && a.length > 25);
    expect(texts.length).toBeGreaterThan(2);
    const never = [id, agg.reference!, agg.title, agg.submitter.name, ...texts, 'HIDE-', 'JOBPLANTED'];
    const all = paramsFor(id, agg.reference!);
    const answered: Record<string, number> = {};
    for (const r of ROUTE_MANIFEST.filter((x) => x.method === 'GET')) {
      const params = Object.fromEntries([...r.path.matchAll(/\{(\w+)\}/g)].map((m) => [m[1]!, all[m[1]!]!]));
      for (const who of ['sam-ortiz', 'noor-haddad']) {
        const res = await w.call(r.id, who, { params });
        const text = JSON.stringify(res.body);
        for (const t of never) expect(text, `${r.id} as ${who} (${res.status}) has ${t.slice(0, 40)}`).not.toContain(JSON.stringify(t).slice(1, -1));
        answered[r.id] = res.status;
      }
    }
    // Only what is about nobody's request answers 200; every route that names this request refuses.
    expect(
      Object.keys(answered)
        .filter((r) => answered[r] === 200)
        .sort(),
    ).toEqual(['me.get', 'sponsors.list', 'submissions.listMine', 'types.getDefinition', 'types.list']);
    for (const r of ROUTE_MANIFEST.filter((x) => x.method === 'GET' && /\{(id|ref)\}/.test(x.path))) expect([403, 404], r.id).toContain(answered[r.id]);
  });
});

describe('a sign-off made against other answers', () => {
  it('after an administrator corrects an answer, the requester sees the state staff see, on the page and in the list; the decision keeps it', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E4');
    const who = 'jamie-doe';
    const states = async () => {
      const v = await w.view(id, who);
      const staff = ok(await w.call('workspace.view', BEA, { params: { id } })).body.domains as { domain: string; state: string }[];
      const mine = Object.fromEntries(v.domainReviews.map((r: { domain: string; status: string }) => [r.domain, r.status === 'needsReReview' ? 'again' : r.status]));
      return { mine, staff: Object.fromEntries(staff.map((d) => [d.domain, d.state])), row: (await w.row(id, who)).progress, view: v };
    };
    const before = await states();
    expect(before.row).toEqual({ signedOff: 3, working: 0, waiting: 0, again: 0 });
    expect(before.mine).toEqual(before.staff);
    const correct = async (text: string) =>
      ok(
        await w.call('submissions.saveAnswers', 'ada-park', {
          params: { id },
          body: { viewId: 'round1', answers: { 'strat.problem': text }, reason: 'HIDE-CORRECTION-REASON', expectedVersion: (await w.load(id)).version },
        }),
      );
    const first = (await w.load(id)).answers['strat.problem'] as string;
    await correct('Managers copy the numbers by hand every week.');
    const after = await states();
    expect(after.row).toEqual({ signedOff: 0, working: 0, waiting: 0, again: 3 });
    expect(after.mine).toEqual(after.staff);
    for (const r of after.view.domainReviews) expect(Object.keys(r).sort()).toEqual(['domain', 'label', 'openedAt', 'status']);
    const said = JSON.stringify([after.view, await w.row(id, who), ok(await w.call('submissions.history', who, { params: { id } })).body]);
    for (const t of ['HIDE-', 'Ada Park', ...(await w.load(id)).domainReviews.map((r) => r.answersHash!)]) expect(said, t).not.toContain(t);

    // Put back, they stand again; once decided, a later correction does not touch them.
    await correct(first);
    expect((await states()).row).toEqual(before.row);
    await w.step(id, BEA, 'toGovernance', { governanceBodyId: 'dec' });
    await w.decide(id);
    const decided = (await w.view(id, who)).domainReviews;
    await correct('Changed after the decision.');
    expect((await w.view(id, who)).domainReviews).toEqual(decided);
    expect(decided.every((r: { status: string }) => r.status === 'signedOff')).toBe(true);
  });

  it('an answer of the domain itself that changes after its sign-off counts too, and costs the request page no extra read', async () => {
    const w = await makeWorld();
    const id = await w.idOf('E3');
    const agg = await w.load(id);
    const doors = await w.rt.deps.doors.load(id);
    expect((await w.row(id, 'jamie-doe')).progress!.signedOff).toBe(1);
    await w.rt.deps.doors.putAnswers(
      agg,
      { state: { ...doors.answers, answers: { ...doors.answers.answers, 'sec.riskClass': 'HIDE-NEW-ANSWER' } }, expectedVersion: doors.answers.version },
      [],
    );
    expect((await w.row(id, 'jamie-doe')).progress).toMatchObject({ signedOff: 0, again: 1 });
    w.spy.reset();
    const v = await w.view(id, 'jamie-doe');
    expect(v.domainReviews.find((r: { domain: string }) => r.domain === 'security').status).toBe('needsReReview');
    expect(v).not.toHaveProperty('doors');
    expect(w.spy.queries.filter((q) => JSON.stringify(q.sk ?? '').includes('DOOR')).length).toBeLessThanOrEqual(1);
  });
});

describe('staff typing that is not marked answered (D-41)', () => {
  it('changes nothing the requester reads after the sign-offs; staff see it at once; marked answered, it counts', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    const domains = await signAll(w, id);
    ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'One more look.' }));
    const read = async () => {
      const { updatedAt: _u, ...row } = (ok(await w.call('submissions.listMine', 'sam')).body.items as SubmissionListItem[]).find((i) => i.id === id)!;
      void _u;
      return { row, view: ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view };
    };
    const staff = async () => (ok(await w.call('workspace.view', 'bea', { params: { id } })).body.domains as { state: string }[]).filter((d) => d.state === 'again').length;
    const before = await read();
    expect(before.row.progress).toEqual({ signedOff: domains.length, working: 0, waiting: 0, again: 0 });
    const free = w.def.views.find((v) => v.id === 'round3')!.questionIds.find((q) => w.def.questions.find((x) => x.id === q)?.type === 'longText')!;
    const save = async (body: object) =>
      ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round3', expectedVersion: await versionOf(w, id), ...body } }));

    await save({ answers: { [free]: 'HIDE-TYPING' } });
    expect(await staff()).toBe(domains.length);
    expect(await read()).toEqual(before);
    await save({ answers: { [free]: 'HIDE-TYPING, longer' } });
    expect(await read()).toEqual(before);

    await save({ answers: { [free]: 'HIDE-TYPING, longer' }, commit: true });
    expect((await read()).row.progress).toEqual({ signedOff: 0, working: 0, waiting: 0, again: domains.length });
  });

  it('a request that is not taken forward keeps its sign-offs, whatever changed before', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    await signAll(w, id);
    const reviews = async () => ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.domainReviews;
    const signed = await reviews();
    expect(signed.every((r: { status: string; comment?: string }) => r.status === 'signedOff' && r.comment)).toBe(true);
    ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'One more look.' }));
    const free = w.def.views.find((v) => v.id === 'round3')!.questionIds.find((q) => w.def.questions.find((x) => x.id === q)?.type === 'longText')!;
    ok(
      await w.call('submissions.saveAnswers', 'bea', {
        params: { id },
        body: { viewId: 'round3', answers: { [free]: 'Changed and shared.' }, commit: true, expectedVersion: await versionOf(w, id) },
      }),
    );
    expect((await reviews()).every((r: { status: string }) => r.status === 'needsReReview')).toBe(true);
    ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Already done elsewhere.' }));
    expect(await reviews()).toEqual(signed);
    const row = (ok(await w.call('submissions.listMine', 'sam')).body.items as SubmissionListItem[]).find((i) => i.id === id)!;
    for (const k of ['progress', 'askedBy']) expect(row, k).not.toHaveProperty(k);
  });
});

describe('since when a request is in its stage, and who asked', () => {
  it('the page and the list say the same in every stage; the asker is named only while more is asked', async () => {
    const w = await makeWorld();
    const who = 'jamie-doe';
    const seen: string[] = [];
    const same = async (id: string): Promise<string> => {
      const [row, view, stored] = [await w.row(id, who), await w.view(id, who), await w.load(id)];
      expect(view.stage.id).toBe(row.stage.id);
      expect([view.stageEnteredAt, row.stageEnteredAt], row.stage.id).toEqual([stored.stageEnteredAt, stored.stageEnteredAt]);
      if (row.stage.id === 'moreInfo') expect(row.askedBy).toBe(view.infoRequest.askedBy);
      else expect(row, row.stage.id).not.toHaveProperty('askedBy');
      seen.push(row.stage.id);
      return view.stageEnteredAt;
    };
    const draft = async () => ok(await w.call('submissions.create', who, { body: { typeId: 'itRequest' } }), 201).body.view?.id as string;
    const gone = await draft();
    await same(gone);
    await w.step(gone, who, 'withdraw');
    await same(gone);

    const asked = await w.idOf('E6');
    await same(asked);
    await w.step(asked, BEA, 'requestInfo', { reason: 'Which unit?', askedQuestionIds: ['basics.title'] });
    await same(asked);
    const refused = await w.idOf('E3');
    await w.change(refused, (a) => ({ ...a, stage: 'triage' }));
    await w.step(refused, BEA, 'disqualify', { reason: 'Not needed.' });
    await same(refused);

    const id = await w.idOf('E4');
    await same(id);
    await w.step(id, BEA, 'toGovernance', { governanceBodyId: 'dec' });
    await same(id);
    await w.decide(id);
    await same(id);
    const stages = (await w.rt.deps.definitions.getPublished('itRequest'))!.workflow.stages.map((s) => s.id);
    expect([...new Set(seen)].sort()).toEqual([...stages].sort());
  });

  it('after an undo both go back to the date before the undone step, and nobody is said to have asked', async () => {
    const w = await makeReviewWorld();
    const { id } = await submitRequest(w);
    const read = async () => {
      const row = (ok(await w.call('submissions.listMine', 'sam')).body.items as SubmissionListItem[]).find((i) => i.id === id)!;
      const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
      expect(view.stageEnteredAt).toBe(row.stageEnteredAt);
      expect(row.askedBy).toBe(view.infoRequest?.askedBy);
      return { at: row.stageEnteredAt, by: row.askedBy };
    };
    const first = await read();
    expect(first.by).toBeUndefined();
    ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'Which unit?' }));
    const asked = await read();
    expect(asked.at > first.at).toBe(true);
    expect(asked.by).toBe('Bea Lin');
    ok(await w.call('workspace.undo', 'bea', { params: { id }, body: { reason: 'Too early.', expectedVersion: await versionOf(w, id) } }));
    expect(await read()).toEqual(first);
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

  const day = (n: number): string => new Date(Date.parse('2026-01-01T00:00:00.000Z') + n * 3_600_000).toISOString();
  /** `n` requests of Noor's, the newest first in the list; `stageOf(0)` is the oldest. */
  const history = async (w: W, n: number, stageOf: (i: number) => string): Promise<string[]> => {
    const { reference: _r, ...real } = await w.load(await w.idOf('E3'));
    void _r;
    const ids: string[] = [];
    for (let i = 0; i < n; i += 1) {
      const id = newId();
      ids.push(id);
      const stage = stageOf(i);
      const asked =
        stage === 'moreInfo' ? { infoRequest: { message: 'm', askedQuestionIds: ['basics.title'], followUpIds: [], by: { oid: 'o', name: 'Bea Lin' }, at: day(i) } } : {};
      await w.rt.deps.submissionWriter.create(
        {
          ...real,
          id,
          title: `Made-up ${i}`,
          submitter: { ...real.submitter, oid: people['noor-haddad']!.oid },
          stage,
          stageEnteredAt: day(i),
          updatedAt: day(i),
          extra: { ...real.extra, ...asked },
          ...(stage === 'domainReview' ? {} : { domainReviews: [] }),
        },
        [],
      );
    }
    return ids;
  };
  const mine = async (w: W, query: Record<string, string> = {}) => {
    ok(await w.call('submissions.listMine', 'noor-haddad', { query }));
    w.spy.reset();
    const body = ok(await w.call('submissions.listMine', 'noor-haddad', { query })).body as MySubmissionsResponse;
    return { body, walk: w.spy.queries.filter((q) => q.pk.startsWith('USER#')).length, own: w.spy.queries.filter((q) => q.pk.startsWith('SUB#')).length };
  };

  it.each([3, 50])('one page of requests (%i): nothing extra is read or sent', async (n) => {
    const w = await makeWorld();
    await history(w, n, (i) => (i === 0 ? 'moreInfo' : 'triage'));
    const r = await mine(w);
    expect(r.body.items).toHaveLength(n);
    expect(r.walk).toBe(1);
    expect(r.own).toBe(n);
    for (const k of ['needsYou', 'needsYouMore']) expect(r.body).not.toHaveProperty(k);
  });

  it('what waits for the requester beyond the first page is there, newest first, once, with the same fields; not on a later page', async () => {
    const w = await makeWorld();
    const ids = await history(w, 60, (i) => (i === 2 || i === 59 ? 'moreInfo' : i === 5 || i === 55 ? 'draft' : i === 4 ? 'withdrawn' : 'triage'));
    const { body, walk } = await mine(w);
    expect(body.items).toHaveLength(50);
    expect(body.needsYou!.map((i) => [i.id, i.stage.id, i.questionCount])).toEqual([
      [ids[5], 'draft', undefined],
      [ids[2], 'moreInfo', 1],
    ]);
    expect(body).not.toHaveProperty('needsYouMore');
    expect(body.total).toBe(60);
    expect(walk).toBe(2);
    const next = await mine(w, { cursor: body.cursor! });
    expect(next.body.items).toHaveLength(10);
    expect(next.body.items.find((i) => i.id === ids[2])).toEqual(body.needsYou![1]);
    expect(next.walk).toBe(1);
    for (const k of ['needsYou', 'needsYouMore']) expect(next.body).not.toHaveProperty(k);
  });

  it('beyond the first page nothing waits: no field', async () => {
    const w = await makeWorld();
    await history(w, 52, () => 'triage');
    const { body } = await mine(w);
    for (const k of ['needsYou', 'needsYouMore']) expect(body).not.toHaveProperty(k);
  });

  it('exactly 50 more fit; with 51 the rest is said', async () => {
    const w = await makeWorld();
    const ids = await history(w, 101, (i) => (i < 50 ? 'draft' : 'triage'));
    let r = await mine(w);
    expect(r.body.needsYou!.map((i) => i.id)).toEqual(ids.slice(0, 50).reverse());
    expect(r.body).not.toHaveProperty('needsYouMore');
    const agg = await w.load(ids[50]!);
    await w.rt.deps.submissionWriter.commit({ ...agg, stage: 'draft' }, agg.version, []);
    r = await mine(w);
    expect(r.body.needsYou).toHaveLength(50);
    expect(r.body.needsYou![0]!.id).toBe(ids[50]);
    expect(r.body.needsYouMore).toBe(true);
  });

  it('when the reading stops at its limit it says there may be more, also with nothing found', async () => {
    const w = await makeWorld();
    const [id] = await history(w, 1, () => 'triage');
    const real = w.rt.deps.submissionReader;
    const one = (await real.listByUser(people['noor-haddad']!.oid)).items[0]!;
    let pages = 0;
    const endless = Object.assign(Object.create(real) as typeof real, {
      listByUser: async () => ((pages += 1), { items: [{ ...one, id: pages === 1 ? id! : `x${pages}` }], cursor: 'more' }),
      countByUser: async () => 1_000_000,
    });
    const r = await listMine({ ...w.rt.deps, submissionReader: endless }, people['noor-haddad']!, {});
    expect(r).not.toHaveProperty('needsYou');
    expect(r.needsYouMore).toBe(true);
    expect(pages).toBeLessThan(50);
  });

  const timed200 = (name: string, make: (() => Promise<{ table: ItemTable; dispose: () => Promise<void> }>) | undefined, limitMs: number): void => {
    it(`200 requests, the old ones waiting for an answer: ${name}`, async () => {
      const made = await make?.();
      try {
        const w = await makeWorld(made?.table);
        await history(w, 200, (i) => (i < 60 ? 'moreInfo' : 'domainReview'));
        const t0 = performance.now();
        const r = await mine(w);
        const ms = Math.round((performance.now() - t0) / 2);
        process.stderr.write(`[listMine timing] ${name}: ${ms} ms for 200 requests, ${r.walk} list reads, ${r.own} request reads\n`);
        expect(r.body.items).toHaveLength(50);
        expect(r.body.needsYou).toHaveLength(50);
        expect(r.body.needsYouMore).toBe(true);
        expect(ms).toBeLessThan(limitMs);
      } finally {
        await made?.dispose();
      }
    }, 120_000);
  };
  timed200('in-memory table', undefined, 3_000);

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
      // The copies have no answers of the domains, so the copied sign-off of Security no longer matches: it needs another look.
      expect(items.every((i) => i.progress?.again === 1 && i.progress.waiting === 3)).toBe(true);
      expect(ms).toBeLessThan(limitMs);
    }, 120_000);
  };
  timed('in-memory table', undefined, 3_000);
  describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
    guardToDynamoLocal();
    timed('DynamoDB Local', freshDynamoTable, 5_000);
    timed200('DynamoDB Local', freshDynamoTable, 5_000);
  });
});

// D-101: the earlier rounds of "ask for more information" are the requester's own question and reply, and nothing else of the step's event.
describe('earlier rounds of "ask for more information" reach only their owner, and only as the question and their own reply', () => {
  let disposeRounds: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await disposeRounds?.();
    disposeRounds = undefined;
  });
  const rounds = (name: string, make?: () => Promise<{ table: ItemTable; dispose: () => Promise<void> }>) =>
    it(`two rounds on a request full of staff material, on every route: ${name}`, async () => {
      const made = await make?.();
      disposeRounds = made?.dispose;
      const w = await makeWorld(made?.table);
      const id = await w.idOf('E6');
      const who = 'jamie-doe';
      const answer = async (text: string) => {
        ok(
          await w.call('submissions.saveAnswers', who, {
            params: { id },
            body: { viewId: 'infoResponse', answers: { 'info.response': text }, expectedVersion: (await w.load(id)).version },
          }),
        );
        await w.step(id, who, 'respondInfo');
      };
      await w.step(id, BEA, 'requestInfo', { reason: 'Which unit?', askedQuestionIds: ['basics.title'] });
      await answer('The front desk.');
      // Staff material is on the request when the second ask copies what it replaces onto its event.
      await plant(w, id);
      await w.step(id, BEA, 'requestInfo', { reason: 'And who reads it?', askedQuestionIds: ['basics.title'] });
      // The event itself holds the staff-side copy (the coordinator reads it); the requester gets none of it, on any route.
      const raw = JSON.stringify((await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'requestInfo'));
      expect(raw).toContain('The front desk.');
      const good = await sweep(w, id, who, {}, {});
      expect(good).toContain('submissions.get');
      const v = JSON.stringify(await w.view(id, who));
      expect(v).toContain('"earlierInfo":[{"question":"Which unit?","askedBy":"Bea Lin"');
      expect(v).toContain('The front desk.');
      for (const route of ['submissions.history', 'submissions.byReference', 'submissions.listMine']) {
        const r = JSON.stringify(ok(await w.call(route, who, { params: { id, ref: (await w.load(id)).reference ?? '' }, query: {} })).body);
        expect(r, route).not.toMatch(/"before"|infoReply|"detail"/);
      }
      // Another requester reads none of it, on any GET route.
      for (const route of ROUTE_MANIFEST.filter((r) => r.method === 'GET').map((r) => r.id)) {
        const r = await w.call(route, 'sam-ortiz', { params: { ...paramsFor(id, (await w.load(id)).reference!) } });
        expect(JSON.stringify(r.body), route).not.toMatch(/The front desk|Which unit\?|earlierInfo/);
      }
    }, 120_000);
  rounds('in-memory table');
  describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
    guardToDynamoLocal();
    rounds('DynamoDB Local', freshDynamoTable);
  });
});
