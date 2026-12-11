// With no door requirements (the seeded Innovation type) the review and transition responses are what they were before
// doors existed (D08), and no door item is read. The snapshot was recorded on the code before the change.
import { describe, expect, it } from 'vitest';
import { ok, versionOf } from '../workspace/world.ts';
import { inReview, makeReviewWorld, reviewsOf, reviewVersion, REVIEWER_OF, toGovernance } from './world.ts';

describe('Innovation requests, with no door requirements', () => {
  it('answer exactly as before and read no door state', async () => {
    const w = await makeReviewWorld();
    let doorReads = 0;
    const doors = w.rt.deps.doors;
    w.rt.deps.doors = { ...doors, load: async (id: string) => (doorReads += 1, doors.load(id)) } as typeof doors;
    const id = await inReview(w);
    const seen: Record<string, unknown> = {};
    const take = (label: string, r: { status: number; body: unknown }) => {
      seen[label] = { status: r.status, body: r.body };
    };
    take('staff request', await w.call('submissions.get', 'bea', { params: { id } }));
    take('owner request', await w.call('submissions.get', 'sam', { params: { id } }));
    take('security review', await w.call('review.get', 'dana', { params: { id, domain: 'security' } }));
    take('ai review', await w.call('review.get', 'bea', { params: { id, domain: 'ai' } }));
    take('security queue', await w.call('review.queue', 'dana', { params: { typeId: 'innovation', domain: 'security' } }));
    take('early governance', await toGovernance(w, id));
    take('security assign', await w.call('review.assign', 'dana', { params: { id, domain: 'security' }, body: { oid: 'oid-dana', expectedVersion: await reviewVersion(w, id, 'security') } }));
    for (const { domain } of await reviewsOf(w, id)) {
      take(`${domain} sign-off`, await w.call('review.signOff', REVIEWER_OF[domain]!, { params: { id, domain }, body: { comment: 'Fine.', expectedVersion: await reviewVersion(w, id, domain) } }));
    }
    take('security withdraw', await w.call('review.withdraw', 'dana', { params: { id, domain: 'security' }, body: { reason: 'Look again.', expectedVersion: await reviewVersion(w, id, 'security') } }));
    take('re-sign', await w.call('review.signOff', 'dana', { params: { id, domain: 'security' }, body: { expectedVersion: await reviewVersion(w, id, 'security') } }));
    take('to governance', ok(await toGovernance(w, id)));
    take('after, staff', await w.call('submissions.get', 'bea', { params: { id } }));
    take('after, owner', await w.call('submissions.get', 'sam', { params: { id } }));
    expect(await versionOf(w, id)).toBeGreaterThan(1);
    expect(doorReads).toBe(0);
    expect(JSON.stringify(seen, null, 1)).toMatchSnapshot();
  });
});
