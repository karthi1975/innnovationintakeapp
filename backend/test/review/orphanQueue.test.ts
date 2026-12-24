// B7 and B9: a leftover open review (stored under its status key by an older send) is neither listed nor counted in the reviewer queue.
import { describe, expect, it } from 'vitest';
import { domainReviewItem } from '../../src/adapters/table/mappers/submissions.ts';
import { makeReviewWorld, inReview } from './world.ts';
import { ok } from '../workspace/world.ts';

describe('the domain queue and a leftover open review', () => {
  it('does not list it and does not count it, in the list total or the tab counts', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    const queue = async () => ok(await w.call('review.queue', 'dana', { params: { typeId: 'innovation', domain: 'security' }, query: { status: 'awaiting' } })).body;
    expect((await queue()).items.map((i: { id: string }) => i.id)).toContain(id);

    // The stored routing drops Security, but the review item is left as an older send wrote it: open, under "awaiting".
    const agg = (await w.rt.deps.submissionReader.load(id))!;
    const routing = agg.extra['routing'] as { results: { domain: string; final: boolean | null }[] };
    const before = routing.results;
    const asOld = domainReviewItem(agg.domainReviews.find((r) => r.domain === 'security')!, { ...agg, extra: { ...agg.extra, routing: { ...routing, results: before } } });
    await w.rt.deps.submissionWriter.commit({ ...agg, extra: { ...agg.extra, routing: { ...routing, results: before.map((r) => (r.domain === 'security' ? { ...r, final: false } : r)) } } }, agg.version, []);
    await w.rt.table.transact([{ kind: 'put', item: asOld }]);

    const after = await queue();
    expect(after.items.map((i: { id: string }) => i.id)).not.toContain(id);
    expect(after.total).toBe(0);
    expect(after.counts.awaiting).toBe(0);
  });
});
