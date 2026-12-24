// S2 (ARCH-all-screens ADR-S1): GET /api/queues/{typeId}/work, the coordinator's one list of open requests with the reason each is here,
// and `domains` on the workspace view. Real routes over the in-memory table; made-up data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkItem, WorkListResponse, WorkReason } from '@intake/shared/api/workspace';
import type { SubmissionAggregate } from '@intake/shared/ports/models';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { makeAggregate, newId } from '../helpers/aggregates.ts';
import { inReview, REVIEWER_OF, signOff, toGovernance, makeReviewWorld } from '../review/world.ts';
import { inAssessment, ok, submitRequest, transition, versionOf, type World } from './world.ts';

const work = (w: World, who: string | undefined, query: Record<string, string> = {}, typeId = 'innovation') => w.call('workspace.workList', who, { params: { typeId }, query });
const items = async (w: World, who = 'bea', query: Record<string, string> = {}): Promise<WorkItem[]> => (ok(await work(w, who, query)).body as WorkListResponse).items;
const whyOf = (list: WorkItem[], id: string): WorkReason | undefined => list.find((i) => i.id === id)?.why;
const rowOf = (list: WorkItem[], id: string): WorkItem => list.find((i) => i.id === id)!;
const flag = async (w: World, id: string, domain: string, who: string) => {
  const r = await w.call('review.flag', who, { params: { id, domain }, body: { reason: 'This is an internal tool with no data.' } });
  expect(r.status).toBe(201);
};

describe('each reason appears for the right request', () => {
  it('chooseReviewers: a new request waits in triage for the coordinator, and says so again after the requester replied', async () => {
    const w = await makeReviewWorld();
    const fresh = await submitRequest(w, 'sam');
    let list = await items(w);
    expect(whyOf(list, fresh.id)).toEqual({ kind: 'chooseReviewers', answered: false });
    expect(rowOf(list, fresh.id)).toMatchObject({ group: 'needsYou', stage: { id: 'triage' }, title: 'Automated discharge reminders' });
    ok(await transition(w, fresh.id, 'bea', 'requestInfo', { reason: 'Which unit would try this first?' }));
    expect(whyOf(await items(w), fresh.id)).toEqual({ kind: 'waitingRequester' });
    expect(rowOf(await items(w), fresh.id).group).toBe('waiting');
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id: fresh.id }, body: { viewId: 'infoResponse', answers: { 'info.response': 'The cardiology unit.' }, expectedVersion: await versionOf(w, fresh.id) } }));
    ok(await transition(w, fresh.id, 'sam', 'respondInfo'));
    list = await items(w);
    expect(whyOf(list, fresh.id)).toEqual({ kind: 'chooseReviewers', answered: true });
    expect(rowOf(list, fresh.id).group).toBe('needsYou');
  });

  it('assessment: an older type\'s request being assessed needs the coordinator', async () => {
    const w = await makeReviewWorld();
    const id = await inAssessment(w);
    expect(whyOf(await items(w), id)).toEqual({ kind: 'assessment' });
    expect(rowOf(await items(w), id).group).toBe('needsYou');
  });

  it('waitingDomains while any IT domain has not signed off, even after one has', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    expect(whyOf(await items(w), id)).toEqual({ kind: 'waitingDomains' });
    expect(rowOf(await items(w), id).group).toBe('waiting');
    ok(await signOff(w, id, 'security'));
    expect(whyOf(await items(w), id)).toEqual({ kind: 'waitingDomains' });
  });

  it('chooseBody once every routed domain has signed off', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    for (const d of (await w.rt.deps.submissionReader.load(id))!.domainReviews.map((r) => r.domain)) ok(await signOff(w, id, d));
    const row = rowOf(await items(w), id);
    expect(row.why).toEqual({ kind: 'chooseBody' });
    expect(row.group).toBe('needsYou');
    expect(row.attentionReason).toBe('Every IT domain has signed off. Ready for governance.');
  });

  it('waitingGovernance names the body once the request is with governance', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    for (const d of (await w.rt.deps.submissionReader.load(id))!.domainReviews.map((r) => r.domain)) ok(await signOff(w, id, d));
    ok(await toGovernance(w, id));
    const row = rowOf(await items(w), id);
    expect(row.why).toMatchObject({ kind: 'waitingGovernance' });
    expect((row.why as { body: string }).body).toMatch(/DEC/i);
    expect(row.group).toBe('waiting');
  });

  it('flag: an open misroute flag names the domain, and needs the coordinator', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    await flag(w, id, 'security', 'dana');
    const row = rowOf(await items(w), id);
    expect(row.why).toEqual({ kind: 'flag', domain: 'security', label: 'Security' });
    expect(row.group).toBe('needsYou');
    expect(row.domains?.find((d) => d.domain === 'security')).toMatchObject({ flagged: true });
    expect(row.domains?.find((d) => d.domain === 'ai')?.flagged).toBeUndefined();
  });

  it('conflict: a check the requester kept and nobody dismissed', async () => {
    const w = await makeReviewWorld();
    const kept = makeAggregate({ stage: 'triage', previousStage: 'draft', extra: { routing: { results: [], computedAt: '2026-01-05T09:00:00.000Z', checkKept: [{ questionId: 'route.usesAI', phrase: 'a made-up phrase', answer: 'no', at: '2026-01-05T09:00:00.000Z' }] } } });
    await w.rt.deps.submissionWriter.create(kept, []);
    const row = rowOf(await items(w), kept.id);
    expect(row.why).toEqual({ kind: 'conflict' });
    expect(row.group).toBe('needsYou');
  });

  it('the first reason that applies wins: conflict over flag over choose-body', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    for (const d of (await w.rt.deps.submissionReader.load(id))!.domainReviews.map((r) => r.domain)) ok(await signOff(w, id, d));
    expect(whyOf(await items(w), id)?.kind).toBe('chooseBody');
    await flag(w, id, 'security', 'dana');
    expect(whyOf(await items(w), id)?.kind).toBe('flag');
    const agg = (await w.rt.deps.submissionReader.load(id))!;
    const withKept: SubmissionAggregate = { ...agg, extra: { ...agg.extra, routing: { results: [], computedAt: agg.updatedAt, checkKept: [{ questionId: 'route.usesAI', phrase: 'x', answer: 'no', at: agg.updatedAt }] } } };
    await w.rt.deps.submissionWriter.commit(withKept, agg.version, []);
    expect(whyOf(await items(w), id)?.kind).toBe('conflict');
  });
});

describe('the list', () => {
  it('is oldest wait first, across stages', async () => {
    const w = await makeReviewWorld();
    const mk = (days: number) => makeAggregate({ stage: 'triage', previousStage: 'draft', stageEnteredAt: `2026-01-0${days}T09:00:00.000Z` });
    const [c, a, b] = [mk(7), mk(2), mk(4)];
    for (const x of [c, a, b]) await w.rt.deps.submissionWriter.create(x, []);
    const mine = (await items(w)).filter((i) => [a.id, b.id, c.id].includes(i.id));
    expect(mine.map((i) => i.id)).toEqual([a.id, b.id, c.id]);
    expect(mine.map((i) => i.since)).toEqual([a.stageEnteredAt, b.stageEnteredAt, c.stageEnteredAt]);
  });

  it('leaves out drafts and finished requests', async () => {
    const w = await makeReviewWorld();
    const draft = makeAggregate({ stage: 'draft' });
    const done = makeAggregate({ stage: 'decided', previousStage: 'governance' });
    for (const x of [draft, done]) await w.rt.deps.submissionWriter.create(x, []);
    const ids = (await items(w)).map((i) => i.id);
    expect(ids).not.toContain(draft.id);
    expect(ids).not.toContain(done.id);
  });

  it('"only mine" filters on the assignee', async () => {
    const w = await makeReviewWorld();
    const a = await submitRequest(w, 'sam');
    const b = await submitRequest(w, 'jamie');
    ok(await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: 'oid-bea', expectedVersion: a.version } }));
    const mine = ok(await work(w, 'bea', { assignedToMe: 'true' })).body as WorkListResponse;
    expect(mine.items.map((i) => i.id)).toEqual([a.id]);
    expect(mine.total).toBe(1);
    expect(mine.items[0]).toMatchObject({ assignedToMe: true, assignee: { name: 'Bea Lin' } });
    expect((await items(w, 'ada', { assignedToMe: 'true' })).length).toBe(0);
    expect((await items(w)).map((i) => i.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('returns at most 200, says it was cut, and counts them all; 200 exactly is not cut', async () => {
    const w = await makeReviewWorld();
    const base = Date.parse('2026-01-01T00:00:00.000Z');
    const made: SubmissionAggregate[] = [];
    for (let i = 0; i < 201; i += 1) made.push(makeAggregate({ stage: 'triage', previousStage: 'draft', stageEnteredAt: new Date(base + i * 60_000).toISOString() }));
    for (const m of made.slice(0, 200)) await w.rt.deps.submissionWriter.create(m, []);
    let r = ok(await work(w, 'bea')).body as WorkListResponse;
    expect(r.items).toHaveLength(200);
    expect(r.total).toBe(200);
    expect(r.truncated).toBeUndefined();
    await w.rt.deps.submissionWriter.create(made[200]!, []);
    r = ok(await work(w, 'bea')).body as WorkListResponse;
    expect(r.items).toHaveLength(200);
    expect(r.total).toBe(201);
    expect(r.truncated).toBe(true);
    // It keeps the oldest 200.
    expect(r.items.map((i) => i.id)).not.toContain(made[200]!.id);
  });

  it('reads at most 20 requests at a time', async () => {
    const w = await makeReviewWorld();
    for (let i = 0; i < 45; i += 1) await w.rt.deps.submissionWriter.create(makeAggregate({ stage: 'triage', previousStage: 'draft' }), []);
    const real = w.rt.deps.submissionReader.load.bind(w.rt.deps.submissionReader);
    let flying = 0;
    let peak = 0;
    vi.spyOn(w.rt.deps.submissionReader, 'load').mockImplementation(async (id: string) => {
      flying += 1;
      peak = Math.max(peak, flying);
      await new Promise((r) => setTimeout(r, 1));
      try {
        return await real(id);
      } finally {
        flying -= 1;
      }
    });
    expect((await items(w)).length).toBe(45);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(20);
    vi.restoreAllMocks();
  });

  it('gives each IT domain\'s state and, to the coordinator, who has it', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    const review = (await w.rt.deps.submissionReader.load(id))!.domainReviews.find((r) => r.domain === 'security')!;
    ok(await w.call('review.assign', 'dana', { params: { id, domain: 'security' }, body: { oid: 'oid-dana', expectedVersion: review.version ?? 0 } }));
    ok(await signOff(w, id, 'ai'));
    const row = rowOf(await items(w), id);
    expect(row.domains?.map((d) => [d.domain, d.state])).toEqual(expect.arrayContaining([['security', 'waiting'], ['ai', 'signedOff']]));
    expect(row.domains?.find((d) => d.domain === 'security')).toMatchObject({ assigneeName: 'Dana Cho' });
    expect(row.domains?.every((d) => typeof d.since === 'string' && d.label.length > 0)).toBe(true);
    expect(rowOf(await items(w), id).stage.id).toBe('domainReview');
  });

  it('a request with no routed domain has no `domains`', async () => {
    const w = await makeReviewWorld();
    const a = await submitRequest(w, 'sam');
    expect(rowOf(await items(w), a.id).domains).toBeUndefined();
  });
});

describe('who may read it', () => {
  it('coordinator and admin: 200. Requester, reviewers and an outsider: 403. No sign-in: 401', async () => {
    const w = await makeReviewWorld();
    await submitRequest(w, 'sam');
    const status = async (who: string | undefined) => (await work(w, who)).status;
    expect(await status('bea')).toBe(200);
    expect(await status('ada')).toBe(200);
    expect(await status('sam')).toBe(403);
    expect(await status('jamie')).toBe(403);
    expect(await status('dana')).toBe(403);
    expect(await status('lena')).toBe(403);
    expect(await status('rae')).toBe(403);
    expect(await status(undefined)).toBe(401);
  });

  it('a refused caller learns nothing: the body holds no title, reference or domain', async () => {
    const w = await makeReviewWorld();
    const a = await submitRequest(w, 'sam');
    for (const who of ['sam', 'dana', 'lena']) {
      const r = await work(w, who);
      expect(JSON.stringify(r.body), who).not.toContain('Automated discharge reminders');
      expect(JSON.stringify(r.body), who).not.toContain(a.id);
    }
  });

  it('an unknown type is 404 and a bad filter is 400', async () => {
    const w = await makeReviewWorld();
    expect((await work(w, 'bea', {}, 'nope')).status).toBe(404);
    expect((await work(w, 'bea', { assignedToMe: 'maybe' })).status).toBe(400);
  });
});

describe('the old stage route and the workspace view', () => {
  it('the stage route answers as before: no group, reason or domains on its rows', async () => {
    const w = await makeReviewWorld();
    const a = await submitRequest(w, 'sam');
    const r = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' } }));
    expect(r.body.items[0]).toMatchObject({ id: a.id, attentionReason: 'Unassigned' });
    for (const k of ['group', 'why', 'since', 'domains']) expect(Object.keys(r.body.items[0]), k).not.toContain(k);
    expect(Object.keys(r.body).sort()).toEqual(['items', 'stage', 'total', 'typeId']);
  });

  it('the workspace view carries `domains` with who has each and any open flag, for the coordinator', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    await flag(w, id, 'ai', REVIEWER_OF['ai']!);
    const view = ok(await w.call('workspace.view', 'bea', { params: { id } })).body;
    expect(view.domains.map((d: { domain: string }) => d.domain)).toEqual(expect.arrayContaining(['ai', 'security']));
    expect(view.domains.find((d: { domain: string }) => d.domain === 'ai')).toMatchObject({ state: 'waiting', flagged: true });
    const lone = ok(await w.call('workspace.view', 'bea', { params: { id: (await submitRequest(w, 'sam')).id } })).body;
    expect(lone.domains).toBeUndefined();
  });

  it('the workspace view is still refused to a requester and a reviewer', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    for (const who of ['sam', 'dana']) expect((await w.call('workspace.view', who, { params: { id } })).status, who).toBe(403);
  });
});

// 200 made-up requests, half in triage and half in domain review with their reviews open (copies of one real request), read through the
// route on the in-memory table and, when DYNAMODB_LOCAL_ENDPOINT is set, on DynamoDB Local with its own table. The time is written to stderr.
function timedSuite(name: string, makeTable: (() => Promise<{ table?: ItemTable; dispose: () => Promise<void> }>) | undefined, limitMs: number): void {
  describe(`200 requests: ${name}`, () => {
    let dispose: (() => Promise<void>) | undefined;
    afterEach(async () => {
      await dispose?.();
      dispose = undefined;
    });
    it('answers with 200 rows, each with its reason, inside the time limit', async () => {
      const made = makeTable ? await makeTable() : { table: undefined, dispose: async () => undefined };
      dispose = made.dispose;
      const w = await makeReviewWorld(made.table);
      const real = (await w.rt.deps.submissionReader.load(await inReview(w)))!;
      const base = Date.parse('2026-02-01T00:00:00.000Z');
      for (let i = 0; i < 200; i += 1) {
        const at = new Date(base + i * 60_000).toISOString();
        const id = newId();
        const rest: SubmissionAggregate = { ...real };
        delete rest.reference;
        await w.rt.deps.submissionWriter.create(i % 2 === 0 ? { ...rest, id, title: `Made-up request ${i}`, stageEnteredAt: at } : { ...rest, id, title: `Made-up request ${i}`, stage: 'triage', previousStage: 'draft', domainReviews: [], stageEnteredAt: at }, []);
      }
      const t0 = performance.now();
      const r = ok(await work(w, 'bea')).body as WorkListResponse;
      const ms = Math.round(performance.now() - t0);
      process.stderr.write(`[workList timing] ${name}: ${ms} ms for ${r.items.length} of ${r.total} requests\n`);
      expect(r.items).toHaveLength(200);
      expect(r.total).toBe(201);
      expect(r.truncated).toBe(true);
      const withDomains = r.items.filter((i) => i.domains !== undefined);
      expect(withDomains.length).toBeGreaterThanOrEqual(99);
      expect(r.items.every((i) => i.why.kind.length > 0 && i.since.length > 0)).toBe(true);
      expect(ms).toBeLessThan(limitMs);
    }, 120_000);
  });
}

timedSuite('in-memory table', undefined, 5_000);

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  timedSuite('DynamoDB Local', freshDynamoTable, 15_000);
});
