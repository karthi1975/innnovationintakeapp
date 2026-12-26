// A request that was decided, reopened and decided again: the second decision is new to the requester, whatever they saw before.
import { describe, expect, it } from 'vitest';
import { ok, transition, versionOf, type World } from '../workspace/world.ts';
import { inReview, makeReviewWorld, PEOPLE_RV, saveDecision, signAll, toGovernance } from './world.ts';

const waiting = (w: World) => w.rt.deps.attention.count({ oid: PEOPLE_RV['sam']!.oid, roles: [] });
const seenByOwner = async (w: World, id: string) => ok(await w.call('submissions.get', 'sam', { params: { id } })).body.decisionSeen as boolean;

async function decide(w: World, id: string, decision: string): Promise<void> {
  ok(await toGovernance(w, id));
  ok(await saveDecision(w, id, { 'gov.decision': decision, 'gov.date': '2026-03-31' }));
  ok(await transition(w, id, 'bea', 'recordDecision'));
}

describe('a second decision', () => {
  it('waits for the requester again after a reopen', async () => {
    const w = await makeReviewWorld();
    const id = await inReview(w);
    await signAll(w, id);
    await decide(w, id, 'declined');
    expect(await waiting(w)).toBe(1);
    ok(await w.call('submissions.seen', 'sam', { params: { id }, body: { expectedVersion: await versionOf(w, id) } }));
    expect([await waiting(w), await seenByOwner(w, id)]).toEqual([0, true]);

    ok(await transition(w, id, 'ada', 'reopen', { reason: 'New facts.' }));
    expect(await seenByOwner(w, id)).toBe(false);
    ok(await transition(w, id, 'bea', 'sendToDomains'));
    // The answers did not change, so the sign-offs still stand.
    await decide(w, id, 'approved');
    expect([await waiting(w), await seenByOwner(w, id)]).toEqual([1, false]);
    ok(await w.call('submissions.seen', 'sam', { params: { id }, body: {} }));
    expect([await waiting(w), await seenByOwner(w, id)]).toEqual([0, true]);
  });
});
