// A request stays on the version it was sent on. When a later version gives a stage or an IT domain another id, the lists still hold the
// requests of the earlier version, and who may read them is decided exactly as before.
import { expect, it } from 'vitest';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import type { Definition } from '@intake/shared/definitions/types';
import type { WorkListResponse } from '@intake/shared/api/workspace';
import { inReview, makeReviewWorld, signOff } from '../review/world.ts';
import { ok, submitRequest, transition, versionOf, type World } from './world.ts';

/** Publishes the next version with one id changed wherever the definition names it. */
async function rename(w: World, from: string, to: string): Promise<void> {
  const def = (await w.rt.deps.definitions.getPublished('innovation'))!;
  const text = JSON.stringify(def).replaceAll(`"${from}"`, `"${to}"`).replaceAll(`"domain:${from}"`, `"domain:${to}"`);
  await w.rt.deps.definitionStore.publish('innovation', JSON.parse(text) as Definition, def.version, 'renamed', 'system:test');
}
const stage = (w: World, who: string, id: string, query: Record<string, string> = {}) => w.call('workspace.queue', who, { params: { typeId: 'innovation', stage: id }, query });
const domain = (w: World, who: string, id: string, status = 'awaiting') => w.call('review.queue', who, { params: { typeId: 'innovation', domain: id }, query: { status } });
const work = async (w: World): Promise<WorkListResponse> => ok(await w.call('workspace.workList', 'bea', { params: { typeId: 'innovation' } })).body as WorkListResponse;
const ids = (r: { body: { items: { id: string }[] } }) => r.body.items.map((i) => i.id);

export function olderVersionQueues(make: () => Promise<ItemTable | undefined>): void {
  const world = async () => makeReviewWorld(await make());

  it("the coordinator's list and the stage list keep a request whose stage a later version calls something else", async () => {
    const w = await world();
    const { id: old } = await submitRequest(w);
    await rename(w, 'triage', 'firstLook');
    const { id: fresh } = await submitRequest(w);

    const list = await work(w);
    expect(list.items.map((i) => [i.id, i.stage.id])).toEqual(
      expect.arrayContaining([
        [old, 'triage'],
        [fresh, 'firstLook'],
      ]),
    );
    expect(list.total).toBe(2);

    const before = ok(await stage(w, 'bea', 'triage'));
    expect(ids(before)).toEqual([old]);
    expect(before.body).toMatchObject({ total: 1, stage: { id: 'triage', label: expect.any(String) } });
    expect(ids(ok(await stage(w, 'bea', 'firstLook')))).toEqual([fresh]);
    // It can be worked on from there.
    ok(await transition(w, old, 'bea', 'requestInfo', { reason: 'Which unit?' }));
    expect(ids(ok(await stage(w, 'bea', 'triage')))).toEqual([]);

    expect((await stage(w, 'bea', 'never')).status).toBe(400);
    expect((await stage(w, 'bea', 'draft')).status).toBe(400);
    for (const who of ['sam', 'dana', 'lena']) expect((await stage(w, who, 'triage')).status, who).toBe(403);
  });

  it('a reviewer keeps the requests of a domain a later version calls something else; a reviewer of another domain still gets nothing', async () => {
    const w = await world();
    const id = await inReview(w);
    await rename(w, 'security', 'infoSecurity');

    const mine = ok(await domain(w, 'dana', 'security'));
    expect(ids(mine)).toEqual([id]);
    expect(mine.body).toMatchObject({ total: 1, counts: { awaiting: 1, needsReReview: 0, signedOff: 0 }, domain: { id: 'security', label: 'Security' } });

    for (const who of ['lena', 'rae', 'sam']) {
      const refused = await domain(w, who, 'security');
      expect(refused.status, who).toBe(403);
      expect(JSON.stringify(refused.body), who).not.toContain(id);
    }
    // The old role opens nothing of the new domain, and a domain no version ever had does not exist.
    expect((await domain(w, 'dana', 'infoSecurity')).status).toBe(403);
    expect((await domain(w, 'lena', 'neverWas')).status).toBe(403);
    expect((await domain(w, 'ada', 'neverWas')).status).toBe(400);
  });

  it("whether a review is open is judged by the request's own version: one that is back with the coordinator is not a reviewer's work", async () => {
    const w = await world();
    const back = await inReview(w);
    const open = await inReview(w);
    ok(await transition(w, back, 'bea', 'backToAssessment', { reason: 'One answer was wrong.' }));
    await rename(w, 'assessment', 'scoping');
    await rename(w, 'domainReview', 'itReview');
    const q = ok(await domain(w, 'dana', 'security'));
    expect(ids(q)).toEqual([open]);
    expect(q.body.counts.awaiting).toBe(1);
  });

  it('a sign-off that is out of date is still found when the review stage has another id now', async () => {
    const w = await world();
    const id = await inReview(w);
    ok(await signOff(w, id, 'security'));
    const agg = (await w.rt.deps.submissionReader.load(id))!;
    const domainReviews = agg.domainReviews.map((r) => (r.domain === 'security' ? { ...r, answersHash: 'made-against-other-answers' } : r));
    await w.rt.deps.submissionWriter.commit({ ...agg, domainReviews }, await versionOf(w, id), []);
    const counts = async () => ok(await domain(w, 'dana', 'security', 'needsReReview')).body.counts;
    expect(await counts()).toEqual({ awaiting: 0, needsReReview: 1, signedOff: 0 });
    await rename(w, 'domainReview', 'itReview');
    expect(await counts()).toEqual({ awaiting: 0, needsReReview: 1, signedOff: 0 });
  });
}
