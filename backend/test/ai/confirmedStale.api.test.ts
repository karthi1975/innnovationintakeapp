// QA findings 2 and 5, through the real routes: a confirmed score or summary is flagged in words once the answers it was made
// from change (the sign-off hash rule), the earlier confirmation is kept, the reviewer or analyst can confirm again, and the owner
// reads the scale maximum and a role with the IT domain, never a person's name.
import { describe, expect, it } from 'vitest';
import { CONFIRMED_BEFORE_CHANGE } from '@intake/shared/api/ai';
import { ask, inDomainReview, inGovernance, makeStaffWorld, ok, reviewOf, type StaffWorld } from './staffWorld.ts';

const score = async (w: StaffWorld, id: string, who = 'dana') => ok(await w.call('scores.get', who, { params: { id, domain: 'security' } })).body;
const summary = async (w: StaffWorld, id: string, who = 'bea') => ok(await w.call('summary.get', who, { params: { id } })).body;
const mine = async (w: StaffWorld, id: string) => ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;

/** The request's answers change the way they would after confirmation: one answer of the request is rewritten. */
async function changeAnAnswer(w: StaffWorld, id: string): Promise<void> {
  const agg = (await w.rt.deps.submissionReader.load(id))!;
  const round1 = w.def.views.find((v) => v.id === 'round1')!;
  const q = w.def.questions.find((x) => round1.questionIds.includes(x.id) && x.type === 'longText' && x.visibleWhen === undefined)!;
  await w.rt.deps.submissionWriter.commit({ ...agg, answers: { ...agg.answers, [q.id]: 'An answer rewritten after the confirmation.' } }, agg.version, [], [], []);
}

async function confirmedScore(): Promise<{ w: StaffWorld; id: string }> {
  const w = await makeStaffWorld();
  const id = await inDomainReview(w);
  ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
  const v = await score(w, id);
  ok(await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: v.draft.suggestionId, decision: 'accept', expectedVersion: v.version } }));
  return { w, id };
}

describe('a confirmed score after the answers change (finding 2)', () => {
  it('is flagged in words for staff and the owner, keeps the earlier confirmation, and can be confirmed again', async () => {
    const { w, id } = await confirmedScore();
    expect((await score(w, id)).confirmed.outdated).toBe(false);
    expect((await mine(w, id)).scores[0].outdated).toBeUndefined();

    await changeAnAnswer(w, id);
    const staff = (await score(w, id)).confirmed;
    expect(staff).toMatchObject({ outdated: true, outdatedLabel: CONFIRMED_BEFORE_CHANGE, score: 3, confirmedBy: 'Dana Cho' });
    expect(CONFIRMED_BEFORE_CHANGE).toBe('Confirmed before the answers changed');
    const owner = (await mine(w, id)).scores[0];
    expect(owner).toMatchObject({ outdated: true, outdatedLabel: CONFIRMED_BEFORE_CHANGE, score: 3 });
    expect((await reviewOf(w, id, 'security')).assessment).toMatchObject({ score: 3, confirmedBy: 'Dana Cho' });

    // The reviewer asks again and confirms again: the flag goes.
    ok(await ask(w, id, 'dana', 'domainScore', 'security'), 202);
    const v = await score(w, id);
    expect(v.confirmed.outdated).toBe(true);
    ok(await w.call('scores.decide', 'dana', { params: { id, domain: 'security' }, body: { suggestionId: v.draft.suggestionId, decision: 'accept', expectedVersion: v.version } }));
    expect((await score(w, id)).confirmed.outdated).toBe(false);
    expect((await mine(w, id)).scores[0].outdated).toBeUndefined();
  });
});

describe('a confirmed summary after the answers change (finding 2)', () => {
  it('is flagged for staff and the owner, kept, and can be confirmed again by the analyst', async () => {
    const w = await makeStaffWorld();
    const id = await inGovernance(w);
    ok(await ask(w, id, 'bea', 'committeeSummary'), 202);
    const v = await summary(w, id);
    ok(await w.call('summary.decide', 'bea', { params: { id }, body: { suggestionId: v.draft.suggestionId, decision: 'accept', expectedVersion: v.version } }));
    expect((await summary(w, id)).confirmed.outdated).toBe(false);
    expect((await mine(w, id)).committeeSummaryOutdated).toBeUndefined();

    await changeAnAnswer(w, id);
    const staff = (await summary(w, id)).confirmed;
    expect(staff).toMatchObject({ outdated: true, outdatedLabel: CONFIRMED_BEFORE_CHANGE, confirmedBy: 'Bea Lin' });
    const owner = await mine(w, id);
    expect(owner.committeeSummary).toBe(staff.text);
    expect(owner.committeeSummaryOutdated).toBe(true);
    expect(owner.committeeSummaryOutdatedLabel).toBe(CONFIRMED_BEFORE_CHANGE);

    ok(await ask(w, id, 'bea', 'committeeSummary'), 202);
    const again = await summary(w, id);
    ok(await w.call('summary.decide', 'bea', { params: { id }, body: { suggestionId: again.draft.suggestionId, decision: 'accept', expectedVersion: again.version } }));
    expect((await summary(w, id)).confirmed.outdated).toBe(false);
    expect((await mine(w, id)).committeeSummaryOutdated).toBeUndefined();
  });
});

describe('what the owner reads of a confirmed score (finding 5)', () => {
  it('carries the scale maximum and the role with the IT domain; no person is named', async () => {
    const { w, id } = await confirmedScore();
    const s = (await mine(w, id)).scores[0];
    expect(s).toMatchObject({ domain: 'security', score: 3, scaleMax: 5, confirmedBy: 'Security reviewer' });
    expect(JSON.stringify(await mine(w, id))).not.toContain('Dana Cho');
    // Staff keep the person's name.
    expect((await score(w, id)).confirmed.confirmedBy).toBe('Dana Cho');
  });
});
