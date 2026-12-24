// R4 and R7 through the real routes: after the decision closes the reviews, the requester still reads every domain's sign-off and
// comment (D-10); a request reopened and then disqualified no longer shows the old decision.
import { describe, expect, it } from 'vitest';
import { makeReviewWorld, inReview, saveDecision, signAll, toGovernance } from './world.ts';
import { ok, transition } from '../workspace/world.ts';

describe('what the requester reads after the decision', () => {
  it('R4: every domain sign-off and its comment stay visible once the reviews are closed', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    const domains = await signAll(w, id);
    ok(await toGovernance(w, id));
    ok(await saveDecision(w, id, { 'gov.decision': 'approved', 'gov.date': '2026-03-31' }));
    ok(await transition(w, id, 'bea', 'recordDecision'));
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.domainReviews.every((r) => (r as { closedAt?: string }).closedAt !== undefined)).toBe(true);

    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(view.domainReviews.map((r: { domain: string }) => r.domain).sort()).toEqual([...domains].sort());
    for (const d of domains) expect(view.domainReviews.find((r: { domain: string }) => r.domain === d)).toMatchObject({ status: 'signedOff', comment: `${d} is fine.` });
    expect(view.decision?.answers['gov.decision']).toBe('approved');
  });

  it('R7: reopened and then disqualified, the old "Approved" is not shown', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    await signAll(w, id);
    ok(await toGovernance(w, id));
    ok(await saveDecision(w, id, { 'gov.decision': 'approved', 'gov.date': '2026-03-31' }));
    ok(await transition(w, id, 'bea', 'recordDecision'));
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.decision).toBeDefined();
    ok(await transition(w, id, 'ada', 'reopen', { reason: 'New facts.' }));
    ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Not taken forward.' }));
    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(view.stage.id).toBe('disqualified');
    expect(view.decision).toBeUndefined();
  });
});
