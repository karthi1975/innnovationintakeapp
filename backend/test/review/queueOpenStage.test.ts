// D6: a request that is back with the coordinator, or closed, is not work for an IT domain. It is neither listed nor counted in the domain
// queue (the `awaiting` and `needsReReview` reads), and it comes back by itself when the request is sent again. Judged on reading, from the
// stage each row carries, so data already stored is right without being changed. Paging never shows an empty page.
import { describe, expect, it } from 'vitest';
import { inReview, makeReviewWorld, reviewsOf } from './world.ts';
import { ok, transition } from '../workspace/world.ts';
import type { World } from '../workspace/world.ts';

const queue = async (w: World, status: string, extra: Record<string, string> = {}, who = 'dana') =>
  ok(await w.call('review.queue', who, { params: { typeId: 'innovation', domain: 'security' }, query: { status, ...extra } })).body;
const ids = (q: { items: { id: string }[] }): string[] => q.items.map((i) => i.id);

describe('the domain queue and a request that is not in a stage where the review is open', () => {
  it('leaves it out of the list and the counts while it is back with the coordinator, and brings it back when it is sent again', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    const other = await inReview(w);
    expect((await queue(w, 'awaiting')).total).toBe(2);
    ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'One answer was wrong.' }));

    const open = await queue(w, 'awaiting');
    const again = await queue(w, 'needsReReview');
    expect(ids(open)).toEqual([other]);
    expect(ids(again)).toEqual([]);
    expect(open.total).toBe(1);
    expect(open.counts).toMatchObject({ awaiting: 1, needsReReview: 0 });
    expect(again.counts).toMatchObject({ awaiting: 1, needsReReview: 0 });
    expect(again.total).toBe(0);

    // sent again: it is work again, with no change to the data
    ok(await transition(w, id, 'bea', 'sendToDomains'));
    const back = [...ids(await queue(w, 'awaiting')), ...ids(await queue(w, 'needsReReview'))];
    expect(back).toContain(id);
  });

  it('leaves it out when the request is not taken forward (Disqualify), with no change to what is stored', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'Not needed.' }));
    ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Not taken forward.' }));
    // the reviews are still stored under an open status: only reading leaves them out
    expect((await reviewsOf(w, id)).some((r) => r.status !== 'signedOff')).toBe(true);
    for (const status of ['awaiting', 'needsReReview']) {
      const q = await queue(w, status);
      expect(ids(q), status).toEqual([]);
      expect(q.total, status).toBe(0);
      expect(q.counts.awaiting + q.counts.needsReReview, status).toBe(0);
    }
  });

  it('shows no empty page: the pages are full and the last one has rows', async () => {
    const w = await makeReviewWorld();
    const made: string[] = [];
    for (let i = 0; i < 5; i += 1) made.push(await inReview(w));
    // the first three (the oldest) leave; two remain, so a page of two taken over the five stored rows would be empty at first
    for (const id of made.slice(0, 3)) ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'Back.' }));
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await queue(w, 'awaiting', { limit: '1', ...(cursor ? { cursor } : {}) });
      expect(page.items.length, `page ${pages}`).toBeGreaterThan(0);
      seen.push(...ids(page));
      expect(page.total).toBe(2);
      cursor = page.cursor;
      pages += 1;
    } while (cursor && pages < 10);
    expect(seen).toEqual(made.slice(3));
    expect(pages).toBe(2);
  });

  it('reads the count the cheap way: no review is loaded for a row whose stage is closed', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    ok(await transition(w, id, 'bea', 'backToAssessment', { reason: 'Back.' }));
    const load = w.rt.deps.submissionReader.load.bind(w.rt.deps.submissionReader);
    let loads = 0;
    w.rt.deps.submissionReader.load = async (x: string) => (loads += 1, load(x));
    await queue(w, 'awaiting');
    expect(loads).toBe(0);
  });
});
