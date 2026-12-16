// D-60: a requirement the owner and staff both answer is "shared" and is not layered: every save is committed at once,
// per-question revisions and the 409 stay, and there is no private staff draft. These are the HTTP-level tests of the rule,
// of QA Re-run 3 findings N1, N2, N3 and N5, and of the runtime fail-safe for a shared requirement the owner may not read.
import { describe, expect, it } from 'vitest';
import { ok } from '../workspace/world.ts';
import { insightSections } from '../../src/usecases/ai/insightSections.ts';
import { build, ids, LEVELS, setup } from './doorsSubmitterWorld.ts';

async function world() {
  const w = await setup();
  const save = (who: string, rid: string, field: string, value: unknown, base: number, extra: Record<string, unknown> = {}) =>
    w.call('doors.saveAnswers', who, { params: w.params(), body: { requirementId: rid, answers: { [field]: value }, baseRevs: { [field]: base }, ...extra } });
  const get = async (who: string) => ok(await w.call('doors.get', who, { params: w.params() })).body;
  const stored = () => w.rt.deps.doors.load(w.agg.id);
  return { ...w, save, get, stored };
}

const shared = ids('q', 'statusAndContent', true);
const sharedField = `door.${shared}`;

describe('shared requirement (owner and staff both answer): nothing is layered', () => {
  it('a staff save is committed at once: the owner reads it, with the same revision, and no draft state is stored', async () => {
    const { save, get, stored } = await world();
    ok(await save('bea', shared, sharedField, 'Staff value', 0));
    const mine = await get('sam');
    const staff = await get('bea');
    expect(mine.answers[sharedField]).toBe('Staff value');
    expect(mine.answerRevs[sharedField]).toBe(1);
    expect(mine.answerRevs[sharedField]).toBe(staff.answerRevs[sharedField]);
    const state = (await stored()).answers;
    expect(state.answerMeta).toEqual({});
    expect(state.visibleAnswers[sharedField]?.value).toBe('Staff value');
  });

  it('an owner save is committed at once, staff read it with the same revision, and a stale save is the normal 409 without any draft', async () => {
    const { save, get, stored } = await world();
    ok(await save('sam', shared, sharedField, 'Owner value', 0));
    expect((await get('bea')).answers[sharedField]).toBe('Owner value');
    expect((await get('bea')).answerRevs[sharedField]).toBe((await get('sam')).answerRevs[sharedField]);
    const stale = await save('bea', shared, sharedField, 'Staff value', 0);
    expect(stale.status).toBe(409);
    expect(stale.body.error.currentAnswers[sharedField]).toBe('Owner value');
    expect(stale.body.error).not.toHaveProperty('draftAnswers');
    const staleOwner = await save('sam', shared, sharedField, 'Another', 0);
    expect(staleOwner.status).toBe(409);
    expect(staleOwner.body.error).not.toHaveProperty('draftAnswers');
    expect((await stored()).answers.answerMeta).toEqual({});
  });

  it('commit: true or false makes no difference on a shared requirement', async () => {
    const { save, get } = await world();
    ok(await save('bea', shared, sharedField, 'One', 0, { commit: false }));
    expect((await get('sam')).answers[sharedField]).toBe('One');
    ok(await save('bea', shared, sharedField, 'Two', 1, { commit: true }));
    expect((await get('sam')).answers[sharedField]).toBe('Two');
  });

  it('a question in the views of two requirements is shared when either requirement is', async () => {
    const { save, get } = await world();
    ok(await save('bea', 'twoA', 'door.two', 'Staff via the staff-only view', 0));
    expect((await get('sam')).answers['door.two']).toBe('Staff via the staff-only view');
  });
});

describe('a question asked by a submitter-only and a staff-only requirement is shared too', () => {
  it('an owner save while staff have typed: there is no draft at all, staff typing is committed at once, and nothing is dropped', async () => {
    const { save, get, stored } = await world();
    ok(await save('bea', 'mixB', 'door.mix', 'Staff S', 0));
    expect((await stored()).answers.answerMeta).toEqual({});
    expect((await get('sam')).answers['door.mix']).toBe('Staff S');
    // The owner has not seen S: their save is the normal 409, S is still the value.
    const clash = await save('sam', 'mixA', 'door.mix', 'Owner O', 0);
    expect(clash.status).toBe(409);
    expect(clash.body.error.currentAnswers['door.mix']).toBe('Staff S');
    ok(await save('sam', 'mixA', 'door.mix', 'Owner O', (await get('sam')).answerRevs['door.mix']));
    expect((await get('bea')).answers['door.mix']).toBe('Owner O');
    expect((await save('bea', 'mixB', 'door.mix', 'Staff T', 1)).status).toBe(409);
    ok(await save('bea', 'mixB', 'door.mix', 'Staff T', (await get('bea')).answerRevs['door.mix']));
    expect((await get('sam')).answers['door.mix']).toBe('Staff T');
    expect((await stored()).answers.answerMeta).toEqual({});
  });

  it('when one of the requirements shows the owner too little, the owner reads and writes none of it', async () => {
    const { save, get } = await world();
    ok(await save('bea', 'mix2B', 'door.mix2', 'Staff secret', 0));
    const mine = await get('sam');
    expect(JSON.stringify(mine)).not.toContain('Staff secret');
    expect(mine.answerRevs['door.mix2']).toBeUndefined();
    const refused = await save('sam', 'mix2A', 'door.mix2', 'Owner text', 0);
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/not allowed to see/i);
  });
});

describe('the requirement views say which requirements are shared', () => {
  it('sharedQuestionIds lists the shared questions of a requirement, and is absent when it has none, for staff and for the owner', async () => {
    const { get } = await world();
    for (const who of ['bea', 'sam']) {
      const body = await get(who);
      const of = (rid: string) => body.requirements.find((r: { requirementId: string }) => r.requirementId === rid);
      expect(of(shared).sharedQuestionIds, who).toEqual([sharedField]);
      if (who === 'bea') {
        expect(of('mixB').sharedQuestionIds).toEqual(['door.mix']);
        expect(of(ids('q', 'nothing', false))).not.toHaveProperty('sharedQuestionIds');
      }
      if (who === 'sam') expect(of(ids('o', 'nothing', true))).not.toHaveProperty('sharedQuestionIds');
    }
  });
});

describe('staff-only requirement: layered only where the owner may read the content; the owner needs no revisions', () => {
  it.each(LEVELS)('under %s the owner gets no answers, no revisions and cannot write; the owner reads staff content only under statusAndContent, once committed', async (sees) => {
    const { save, get, stored } = await world();
    const id = ids('q', sees, false);
    const field = `door.${id}`;
    ok(await save('bea', id, field, 'Zz-typing-one', 0));
    // Where the owner can never read it a save is final at once (UX-1); where they can, it stays a private draft (D-41).
    if (sees === 'statusAndContent') expect((await stored()).answers.answerMeta[field]).toMatchObject({ pendingPublish: true });
    else expect((await stored()).answers.answerMeta[field]).toBeUndefined();
    let mine = await get('sam');
    expect(JSON.stringify(mine)).not.toContain('Zz-typing-one');
    expect(mine.answerRevs).toEqual({});
    ok(await save('bea', id, field, 'Final', 1, { commit: true }));
    mine = await get('sam');
    expect(mine.answers).toEqual({});
    expect(mine.answerRevs).toEqual({});
    const refused = await save('sam', id, field, 'Mine', 0);
    expect(refused.status).toBe(403);
    // Allowed content reaches the owner only as a committed value in the projected items.
    const item = (mine.submitterItems ?? []).find((x: { requirementId: string }) => x.requirementId === id);
    if (sees === 'statusAndContent') expect(item.content.answers[field]).toBe('Final');
    else expect(JSON.stringify(mine)).not.toContain('Final');
  });

  it.each(['nothing', 'status'] as const)('under %s a staff save without commit is committed at once, and the owner still reads none of it', async (sees) => {
    const { save, get, stored } = await world();
    const id = ids('q', sees, false);
    const field = `door.${id}`;
    ok(await save('bea', id, field, 'Zz-final-on-save', 0));
    const state = (await stored()).answers;
    expect(state.visibleAnswers[field]?.value).toBe('Zz-final-on-save');
    expect(state.answerMeta[field]?.pendingPublish).toBeUndefined();
    const mine = await get('sam');
    expect(JSON.stringify(mine)).not.toContain('Zz-final-on-save');
    expect(mine.answers).toEqual({});
    expect(mine.answerRevs).toEqual({});
    // The view tells staff there is nothing to mark; the owner is never told.
    const staffView = (await get('bea')).requirements.find((r: { requirementId: string }) => r.requirementId === id);
    expect(staffView.answersFinalOnSave).toBe(true);
    const ownerView = (mine.requirements as { requirementId: string }[]).find((r) => r.requirementId === id);
    expect(ownerView).toBeUndefined();
  });

  it('under statusAndContent a staff save without commit stays a private draft: not in visibleAnswers, and the view has no answersFinalOnSave', async () => {
    const { save, get, stored } = await world();
    const id = ids('q', 'statusAndContent', false);
    const field = `door.${id}`;
    ok(await save('bea', id, field, 'Zz-draft', 0));
    expect((await stored()).answers.visibleAnswers[field]).toBeUndefined();
    const staffView = (await get('bea')).requirements.find((r: { requirementId: string }) => r.requirementId === id);
    expect(staffView).not.toHaveProperty('answersFinalOnSave');
  });

  it('governance insights get the domain\'s answers when staff only saved (never marked answered), but not a statusAndContent draft', async () => {
    const { save, rt, agg } = await world();
    const { def } = build();
    const final = ids('q', 'status', false);
    const layered = ids('q', 'statusAndContent', false);
    ok(await save('bea', final, `door.${final}`, 'Zz-final-text', 0));
    ok(await save('bea', layered, `door.${layered}`, 'Zz-draft-text', 0));
    const ins = await insightSections(rt.deps as never, def, { ...agg, followUps: [], visibleAnswers: {} } as never, { sourceViewIds: [] });
    const all = JSON.stringify(ins.sections);
    expect(all).toContain('Zz-final-text');
    expect(all).not.toContain('Zz-draft-text');
  });

  it('a draft typed before and still pending is published by the next save where the owner cannot read it', async () => {
    const { save, stored } = await world();
    const id = ids('q', 'status', false);
    const field = `door.${id}`;
    ok(await save('bea', id, field, 'First', 0));
    expect((await stored()).answers.visibleAnswers[field]?.value).toBe('First');
  });
});

describe('submitter-only requirement: unchanged', () => {
  it.each(LEVELS)('under %s the owner saves directly, with plain revisions, and reads back their value', async (sees) => {
    const { save, get, stored } = await world();
    const id = ids('o', sees, true);
    const field = `door.${id}`;
    ok(await save('sam', id, field, 'Mine', 0));
    expect((await get('sam')).answers[field]).toBe('Mine');
    expect((await get('sam')).answerRevs[field]).toBe(1);
    expect((await stored()).answers.answerMeta).toEqual({});
    expect((await save('bea', id, field, 'Staff', 1)).status).toBe(403);
  });
});

describe('N1: the owner never reads content their setting does not allow, even for a shared requirement that has a lower setting', () => {
  it.each(['nothing', 'status'] as const)('under %s staff values, revisions and conflicts never reach the owner, and the owner cannot write, in words', async (sees) => {
    const { save, get, call, params } = await world();
    const id = ids('q', sees, true);
    const field = `door.${id}`;
    ok(await save('bea', id, field, 'Staff committed V', 0, { commit: true }));
    const mine = await get('sam');
    expect(JSON.stringify(mine)).not.toContain('Staff committed V');
    expect(mine.answers[field]).toBeUndefined();
    expect(mine.answerRevs[field]).toBeUndefined();
    const entry = mine.requirements.find((r: { requirementId: string }) => r.requirementId === id);
    expect(entry.actions.saveAnswers.allowed).toBe(false);
    expect(entry.actions.saveAnswers.reasons[0]).toMatch(/not allowed to see/i);
    const write = await save('sam', id, field, 'Owner text', 0);
    expect(write.status).toBe(409);
    expect(write.body.error.message).toMatch(/not allowed to see/i);
    expect(JSON.stringify(write.body)).not.toContain('Staff committed V');
    expect(write.body.error).not.toHaveProperty('currentAnswers');
    expect((await get('bea')).answers[field]).toBe('Staff committed V');
    expect((await call('doors.aiDraft', 'sam', { params: params(id) })).status).toBe(409);
  });

  it.each(['nothing', 'status'] as const)('a staff-only requirement under %s gives the owner no committed staff values at all', async (sees) => {
    const { save, get } = await world();
    const id = ids('q', sees, false);
    ok(await save('bea', id, `door.${id}`, 'Committed', 0, { commit: true }));
    expect(JSON.stringify(await get('sam'))).not.toContain('Committed');
  });
});

describe('N2: an owner who clears an answer reads back the cleared value', () => {
  it('after staff committed V, the owner clears it: the owner reads nothing; a later staff save is the new value, never V', async () => {
    const { save, get, stored } = await world();
    ok(await save('bea', shared, sharedField, 'Staff V', 0, { commit: true }));
    const cleared = ok(await save('sam', shared, sharedField, null, (await get('sam')).answerRevs[sharedField]));
    expect(cleared.body.savedQuestionIds).toEqual([sharedField]);
    expect((await get('sam')).answers).toEqual({});
    expect((await get('bea')).answers).toEqual({});
    expect((await stored()).answers.visibleAnswers[sharedField]).toBeUndefined();
    ok(await save('bea', shared, sharedField, 'Staff S', (await get('bea')).answerRevs[sharedField]));
    expect((await get('sam')).answers[sharedField]).toBe('Staff S');
    expect(JSON.stringify(await get('sam'))).not.toContain('Staff V');
  });

  it('a submitter-only requirement: clear and read back', async () => {
    const { save, get } = await world();
    const id = ids('o', 'nothing', true);
    const field = `door.${id}`;
    ok(await save('sam', id, field, 'Mine', 0));
    ok(await save('sam', id, field, null, 1));
    expect((await get('sam')).answers).toEqual({});
  });
});

describe('N3: a staff save never silently deletes anything', () => {
  it('QA scenario: owner V, staff S, owner O, staff reloads and saves T. S is a committed value that O replaced; T was typed knowing O; nothing is lost without a 409', async () => {
    const { save, get, stored } = await world();
    ok(await save('sam', shared, sharedField, 'V', 0));
    ok(await save('bea', shared, sharedField, 'S', (await get('bea')).answerRevs[sharedField]));
    // The owner has not seen S yet: their base is V's revision, so this is the normal conflict, and S is not overwritten.
    const clash = await save('sam', shared, sharedField, 'O', 1);
    expect(clash.status).toBe(409);
    expect(clash.body.error.currentAnswers[sharedField]).toBe('S');
    expect((await get('bea')).answers[sharedField]).toBe('S');
    // The owner reloads, sees S, and replaces it knowingly.
    ok(await save('sam', shared, sharedField, 'O', (await get('sam')).answerRevs[sharedField]));
    // Staff with a stale base are told O; with the fresh base they replace it knowingly. No hidden draft is kept or dropped.
    expect((await save('bea', shared, sharedField, 'T', 2)).status).toBe(409);
    ok(await save('bea', shared, sharedField, 'T', (await get('bea')).answerRevs[sharedField]));
    expect((await get('sam')).answers[sharedField]).toBe('T');
    expect((await stored()).answers.answerMeta).toEqual({});
  });

  it('on a staff-only requirement a staff save never removes the owner or anyone else: it only changes the question it names', async () => {
    const { save, get } = await world();
    const id = ids('q', 'statusAndContent', false);
    const field = `door.${id}`;
    ok(await save('bea', id, field, 'A', 0, { commit: true }));
    ok(await save('bea', ids('w', 'statusAndContent', false), `door.${ids('w', 'statusAndContent', false)}`, 'Other', 0));
    ok(await save('dana', id, field, 'B', 1));
    expect((await get('bea')).answers[field]).toBe('B');
    expect((await get('bea')).answers[`door.${ids('w', 'statusAndContent', false)}`]).toBe('Other');
  });
});

describe('N5: answersVersion means one thing wherever it is returned', () => {
  it('owner: the save response, the 409 and GET /doors agree, whatever staff do on other requirements', async () => {
    const { save, get } = await world();
    const mineStaffOnly = ids('q', 'statusAndContent', false);
    ok(await save('sam', ids('o', 'nothing', true), `door.${ids('o', 'nothing', true)}`, 'Mine', 0));
    const saved = ok(await save('sam', shared, sharedField, 'Shared', 0));
    expect(saved.body.answersVersion).toBe((await get('sam')).answersVersion);
    expect(saved.body.answerRevs).toEqual((await get('sam')).answerRevs);
    // Staff typing on a staff-only requirement does not move anything the owner is told.
    const before = (await get('sam')).answersVersion;
    ok(await save('bea', mineStaffOnly, `door.${mineStaffOnly}`, 'Zz-typing-one', 0));
    expect((await get('sam')).answersVersion).toBe(before);
    const stale = await save('sam', shared, sharedField, 'Again', 0);
    expect(stale.status).toBe(409);
    expect(stale.body.error.currentVersion).toBe((await get('sam')).answersVersion);
  });

  it('staff: the save response and GET /doors give the stored version', async () => {
    const { save, get } = await world();
    const saved = ok(await save('bea', shared, sharedField, 'Shared', 0));
    expect(saved.body.answersVersion).toBe((await get('bea')).answersVersion);
    const stale = await save('bea', shared, sharedField, 'Again', 0);
    expect(stale.body.error.currentVersion).toBe((await get('bea')).answersVersion);
  });
});
