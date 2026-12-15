import { beforeEach, describe, expect, it } from 'vitest';
import { COUNT_PAGE_SIZE } from '../../src/adapters/table/repositories/TableSubmissionRepository.ts';
import type { ApiResult } from '../helpers/api.ts';
import { PEOPLE_WS, idOf, makeWorld, ok, submitRequest, transition, versionOf, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

describe('work queue', () => {
  it('lists one type and stage, oldest first, with reference, title, submitter, stage, assignee, age and the attention reason', async () => {
    const a = await submitRequest(w, 'sam');
    const b = await submitRequest(w, 'jamie');
    const c = await submitRequest(w, 'sam');
    ok(await w.call('workspace.assign', 'ana', { params: { id: b.id }, body: { oid: PEOPLE_WS['ana']!.oid, expectedVersion: b.version } }));
    const r = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' } }));
    expect(r.body).toMatchObject({ typeId: 'innovation', stage: { id: 'triage', label: 'With a business analyst' } });
    expect(r.body.items.map((i: { id: string }) => i.id)).toEqual([a.id, b.id, c.id]);
    expect(r.body.items[0]).toMatchObject({
      id: a.id,
      reference: expect.stringMatching(/^INN-\d{4}-0001$/),
      title: 'Automated discharge reminders',
      submitterName: 'Sam Ortiz',
      stage: { id: 'triage', label: 'With a business analyst' },
      assignedToMe: false,
      attentionReason: 'Unassigned',
      ageDays: 0,
    });
    expect(r.body.items[0].assignee).toBeUndefined();
    expect(r.body.items[1]).toMatchObject({ assignee: { oid: PEOPLE_WS['ana']!.oid, name: 'Ana Shah' }, attentionReason: 'Assigned to Ana Shah' });
    expect(r.body.items[0].stageEnteredAt).toBeTruthy();
  });

  it('each item carries the request version, so "Assign to me" needs no extra read (B2)', async () => {
    const a = await submitRequest(w, 'sam');
    let r = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' } }));
    expect(r.body.items[0].version).toBe(a.version);
    ok(await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: r.body.items[0].version } }));
    r = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' } }));
    expect(r.body.items[0].version).toBe(await versionOf(w, a.id));
    expect(r.body.items[0].version).toBe(a.version + 1);
  });

  it('the in-memory count for "assigned to me" and the submitter history count read in bounded pages and never scan (M2 cost pinned)', async () => {
    const a = await submitRequest(w, 'sam');
    ok(await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: a.version } }));
    w.spy.reset();
    ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { assignedToMe: 'true' } }));
    ok(await w.call('submissions.get', 'sam', { params: { id: a.id } }));
    ok(await w.call('submissions.history', 'sam', { params: { id: a.id } }));
    expect(w.spy.queries.length).toBeGreaterThan(0);
    // A range read has a page size; the only unbounded reads are one request's own small partition (its root and children).
    for (const q of w.spy.queries) {
      if (q.limit !== undefined) expect(q.limit, q.pk).toBeLessThanOrEqual(COUNT_PAGE_SIZE);
      else expect(q.pk.startsWith('SUB#'), q.pk).toBe(true);
    }
  });

  it('"assigned to me" returns only the caller\'s requests and says "Waiting for you"', async () => {
    const a = await submitRequest(w, 'sam');
    const b = await submitRequest(w, 'sam');
    ok(await w.call('workspace.assign', 'bea', { params: { id: b.id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: b.version } }));
    const mine = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { assignedToMe: 'true' } }));
    expect(mine.body.items.map((i: { id: string }) => i.id)).toEqual([b.id]);
    expect(mine.body.items[0]).toMatchObject({ assignedToMe: true, attentionReason: 'Waiting for you' });
    const theirs = ok(await w.call('workspace.queue', 'ana', { params: { typeId: 'innovation', stage: 'triage' }, query: { assignedToMe: 'true' } }));
    expect(theirs.body.items).toEqual([]);
    const all = ok(await w.call('workspace.queue', 'ana', { params: { typeId: 'innovation', stage: 'triage' } }));
    expect(all.body.items.map((i: { id: string }) => i.id)).toEqual([a.id, b.id]);
  });

  it('pages with a cursor, and "assigned to me" keeps paging until the cursor is gone', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push((await submitRequest(w, 'sam')).id);
    // Bea takes the 2nd and 4th.
    for (const id of [ids[1]!, ids[3]!]) ok(await w.call('workspace.assign', 'bea', { params: { id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: await versionOf(w, id) } }));
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 10; guard += 1) {
      const r: ApiResult = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { limit: '2', ...(cursor ? { cursor } : {}) } }));
      seen.push(...r.body.items.map((i: { id: string }) => i.id));
      cursor = r.body.cursor;
      if (!cursor) break;
    }
    expect(seen).toEqual(ids);
    const mine: string[] = [];
    cursor = undefined;
    for (let guard = 0; guard < 10; guard += 1) {
      const r: ApiResult = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { limit: '2', assignedToMe: 'true', ...(cursor ? { cursor } : {}) } }));
      mine.push(...r.body.items.map((i: { id: string }) => i.id));
      cursor = r.body.cursor;
      if (!cursor) break;
    }
    expect(mine).toEqual([ids[1], ids[3]]);
  });

  it('carries a total equal to the requests reached by paging to the end, for the whole queue and for "assigned to me" (D-52)', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push((await submitRequest(w, 'sam')).id);
    for (const id of [ids[0]!, ids[2]!, ids[3]!]) ok(await w.call('workspace.assign', 'bea', { params: { id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: await versionOf(w, id) } }));
    const pageAll = async (query: Record<string, string>): Promise<{ totals: Set<number>; seen: string[] }> => {
      const totals = new Set<number>();
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const r: ApiResult = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { limit: '2', ...query, ...(cursor ? { cursor } : {}) } }));
        totals.add(r.body.total);
        seen.push(...r.body.items.map((i: { id: string }) => i.id));
        cursor = r.body.cursor;
      } while (cursor);
      return { totals, seen };
    };
    const all = await pageAll({});
    expect([...all.totals]).toEqual([5]);
    expect(all.seen).toHaveLength(5);
    const mine = await pageAll({ assignedToMe: 'true' });
    expect([...mine.totals]).toEqual([3]);
    expect(mine.seen).toHaveLength(3);
    const ana = ok(await w.call('workspace.queue', 'ana', { params: { typeId: 'innovation', stage: 'triage' }, query: { assignedToMe: 'true' } }));
    expect(ana.body).toMatchObject({ items: [], total: 0 });
    const approved = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'assessment' } }));
    expect(approved.body).toMatchObject({ items: [], total: 0 });
    expect((await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { limit: '50' } })).status).toBe(200);
    expect((await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { limit: '51' } })).status).toBe(400);
  });

  it('reads only index queries: every read is a key-condition query on the stage index (no scan, no filter)', async () => {
    await submitRequest(w, 'sam');
    w.spy.reset();
    ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { assignedToMe: 'true' } }));
    expect(w.spy.queries.length).toBeGreaterThan(0);
    for (const q of w.spy.queries) {
      expect(q.index).toBe('GSI2');
      expect(q.pk).toBe('STAGE#innovation#triage');
      expect(Object.keys(q).sort()).not.toContain('filter');
    }
    // The total is a COUNT, or (for "assigned to me") the same key range read in pages: never a scan.
    for (const c of w.spy.counts) expect({ index: c.index, pk: c.pk }).toEqual({ index: 'GSI2', pk: 'STAGE#innovation#triage' });
  });

  it('a stage without a queue (drafts) and an unknown stage or type are refused', async () => {
    const draft = await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'draft' } });
    expect(draft.status).toBe(400);
    expect(draft.body.error.fieldErrors).toHaveProperty('stage');
    expect((await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'nope' } })).status).toBe(400);
    expect((await w.call('workspace.queue', 'bea', { params: { typeId: 'nope', stage: 'triage' } })).status).toBe(404);
    // The eight domain types are published on seed, so the unpublished type is one added to the catalog here.
    await w.rt.deps.definitionStore.putCatalogEntry({ id: 'facilities', label: 'Facilities', description: 'Not available yet.', referencePrefix: 'FAC', order: 10, publishedVersion: null, version: 1 }, null);
    expect((await w.call('workspace.queue', 'bea', { params: { typeId: 'facilities', stage: 'triage' } })).status).toBe(409);
    expect((await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' }, query: { limit: '0' } })).status).toBe(400);
  });

  it('401 without a person; 403 for a submitter and a reviewer; admin may', async () => {
    const p = { params: { typeId: 'innovation', stage: 'triage' } };
    expect((await w.call('workspace.queue', undefined, p)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana', 'mo']) expect((await w.call('workspace.queue', who, p)).status).toBe(403);
    expect((await w.call('workspace.queue', 'ada', p)).status).toBe(200);
  });

  it('shows the stage a request moved to, and drops it from the old one', async () => {
    const a = await submitRequest(w, 'sam');
    const info = await transition(w, a.id, 'bea', 'requestInfo', { reason: 'Which unit would try this first?' });
    expect(info.status).toBe(200);
    const triage = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'triage' } }));
    expect(triage.body.items).toEqual([]);
    const moreInfo = ok(await w.call('workspace.queue', 'bea', { params: { typeId: 'innovation', stage: 'moreInfo' } }));
    expect(moreInfo.body.items.map((i: { id: string }) => i.id)).toEqual([a.id]);
    expect(moreInfo.body.items[0].attentionReason).toBe('Waiting for the person who submitted it');
    void idOf;
  });
});

describe('assignment (D-37, D-45)', () => {
  it('"assign to me" sets the assignee, writes one staff history event, moves the attention item from the BA role to the person, and does not lock', async () => {
    const a = await submitRequest(w, 'sam');
    const before = await w.rt.deps.attention.list({ oid: PEOPLE_WS['bea']!.oid, roles: ['ba'] });
    expect(before.some((i) => i.submissionId === a.id && i.target === 'ROLE#ba')).toBe(true);
    const r = ok(await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: a.version } }));
    expect(r.body).toMatchObject({ version: a.version + 1, assignee: { oid: PEOPLE_WS['bea']!.oid, name: 'Bea Lin' } });
    const stored = (await w.rt.deps.submissionReader.load(a.id))!;
    expect(stored.assignee).toEqual({ oid: PEOPLE_WS['bea']!.oid, name: 'Bea Lin' });
    const events = (await w.rt.deps.submissionReader.history(a.id, { staff: true })).items.filter((e) => e.action === 'assigned');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ visibility: 'staff', actor: { oid: PEOPLE_WS['bea']!.oid } });
    const beaItems = await w.rt.deps.attention.list({ oid: PEOPLE_WS['bea']!.oid, roles: [] });
    expect(beaItems.some((i) => i.submissionId === a.id && i.target === `USER#${PEOPLE_WS['bea']!.oid}`)).toBe(true);
    const role = await w.rt.deps.attention.list({ oid: 'x', roles: ['ba'] });
    expect(role.some((i) => i.submissionId === a.id && i.target === 'ROLE#ba')).toBe(false);
    // Not locked: another BA can still act on it.
    expect((await transition(w, a.id, 'ana', 'requestInfo', { reason: 'Which unit?' })).status).toBe(200);
  });

  it('a BA or admin can reassign to someone else (name required) and clear the assignee', async () => {
    const a = await submitRequest(w, 'sam');
    const noName = await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: PEOPLE_WS['ana']!.oid, expectedVersion: a.version } });
    expect(noName.status).toBe(400);
    expect(noName.body.error.fieldErrors).toHaveProperty('name');
    const to = ok(await w.call('workspace.assign', 'ada', { params: { id: a.id }, body: { oid: PEOPLE_WS['ana']!.oid, name: 'Ana Shah', expectedVersion: a.version } }));
    expect(to.body.assignee).toEqual({ oid: PEOPLE_WS['ana']!.oid, name: 'Ana Shah' });
    const cleared = ok(await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: null, expectedVersion: to.body.version } }));
    expect(cleared.body.assignee).toBeNull();
    expect((await w.rt.deps.submissionReader.load(a.id))!.assignee).toBeUndefined();
  });

  it('assigning the same person again changes nothing', async () => {
    const a = await submitRequest(w, 'sam');
    const one = ok(await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: a.version } }));
    const two = ok(await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: one.body.version } }));
    expect(two.body.version).toBe(one.body.version);
    expect((await w.rt.deps.submissionReader.history(a.id, { staff: true })).items.filter((e) => e.action === 'assigned')).toHaveLength(1);
  });

  it('two BAs assigning on the same version: exactly one succeeds, the other gets 409 with the current version', async () => {
    const a = await submitRequest(w, 'sam');
    const rs = await Promise.all(
      (['bea', 'ana'] as const).map((who) => w.call('workspace.assign', who, { params: { id: a.id }, body: { oid: PEOPLE_WS[who]!.oid, expectedVersion: a.version } })),
    );
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const loser = rs.find((r) => r.status === 409)!;
    expect(loser.body.error).toMatchObject({ code: 'CONFLICT', currentVersion: a.version + 1 });
  });

  it('a stale version is 409; an unknown request is 404; bad bodies are 400', async () => {
    const a = await submitRequest(w, 'sam');
    expect((await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: 1 } })).status).toBe(409);
    expect((await w.call('workspace.assign', 'bea', { params: { id: 'NOPE' }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: 1 } })).status).toBe(404);
    expect((await w.call('workspace.assign', 'bea', { params: { id: a.id }, body: { expectedVersion: 1 } })).status).toBe(400);
  });

  it('401 without a person; 403 for submitters (owner too) and reviewers', async () => {
    const a = await submitRequest(w, 'sam');
    const p = { params: { id: a.id }, body: { oid: PEOPLE_WS['sam']!.oid, name: 'Sam Ortiz', expectedVersion: a.version } };
    expect((await w.call('workspace.assign', undefined, p)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana', 'mo']) expect((await w.call('workspace.assign', who, p)).status).toBe(403);
    expect((await w.rt.deps.submissionReader.load(a.id))!.assignee).toBeUndefined();
  });
});
