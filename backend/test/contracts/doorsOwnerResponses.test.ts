// What the request owner gets back from the door WRITE routes (not only from GET /doors): a stale-answer conflict, a
// save, an outside-form update, a record kept elsewhere, an issue, a refusal on waived work, and an AI draft decision.
// Staff typing that is not committed (D-41), waiver text and staff names stay out of every one of them.
import { describe, expect, it } from 'vitest';
import { suggestionId as makeSuggestionId } from '../../src/ai/suggestionIds.ts';
import { ok } from '../workspace/world.ts';
import { ids, secret, setup } from './doorsSubmitterWorld.ts';

const STAFF = ['Bea Lin', 'Dana Cho', 'Lena Fox'];
const noStaff = (body: unknown): void => {
  const text = JSON.stringify(body);
  for (const n of STAFF) expect(text, n).not.toContain(n);
  for (const key of ['waiver', 'latestSnapshot', 'issuedBy']) expect(text, key).not.toContain(`"${key}":`);
};

describe('the owner never gets staff-only content from a door write', () => {
  it('a stale-answer conflict on a shared requirement carries the committed value, no staff name; staff still see the current value', async () => {
    const { call, params } = await setup();
    const id = ids('q', 'statusAndContent', true);
    const q = `door.${id}`;
    const save = (who: string, value: string, base: number) => call('doors.saveAnswers', who, { params: params(), body: { requirementId: id, answers: { [q]: value }, baseRevs: { [q]: base } } });
    // Staff save a value; it is committed at once. The owner, who has not seen it, saves.
    ok(await save('bea', 'Staff-one', 0));
    const second = await save('sam', 'Owner text', 0);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('CONFLICT');
    expect(second.body.error.currentAnswers[q]).toBe('Staff-one');
    noStaff(second.body);
    // Staff are unchanged: a stale staff save is told the current value as it is.
    ok(await save('sam', 'Owner text', 1));
    const staff = await save('bea', 'Staff again', 0);
    expect(staff.status).toBe(409);
    expect(staff.body.error.currentAnswers[q]).toBe('Owner text');
  });

  it('save-answers success, outside form, record kept elsewhere, issue and the refusal on waived work say nothing staff-only', async () => {
    const { call, params } = await setup();
    // Staff work first, so there is something to leak.
    const f = ids('f', 'nothing', true);
    const e = ids('e', 'nothing', true);
    const d = ids('d', 'nothing', true);
    const w = ids('w', 'nothing', true);
    const q = ids('o', 'nothing', true);
    const staffQ = ids('q', 'nothing', false);
    ok(await call('doors.externalForm', 'dana', { params: params(f), body: { statusId: 'completed', reference: 'REQ-1', link: `https://example.org/${secret('link', f)}`, notes: secret('notes', f), expectedVersion: 0 } }));
    ok(await call('doors.recordedElsewhere', 'lena', { params: params(e), body: { location: secret('place', e), reason: secret('why', e), expectedVersion: 0 } }));
    ok(await call('doors.issue', 'dana', { params: params(d), body: { expectedSeq: 0 } }), 201);
    ok(await call('doors.waive', 'bea', { params: params(w), body: { reason: secret('waiver', w), expectedVersion: 0 } }));
    ok(await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: staffQ, answers: { [`door.${staffQ}`]: 'Staff-uncommitted' }, baseRevs: {} } }));

    // The owner writes to each; what comes back is about their own work only.
    const saved = ok(await call('doors.saveAnswers', 'sam', { params: params(), body: { requirementId: q, answers: { [`door.${q}`]: 'Mine' }, baseRevs: {} } }));
    noStaff(saved.body);
    expect(JSON.stringify(saved.body)).not.toContain('Staff-uncommitted');
    const form = ok(await call('doors.externalForm', 'sam', { params: params(f), body: { statusId: 'completed', reference: 'REQ-2', expectedVersion: 1 } }));
    noStaff(form.body);
    expect(JSON.stringify(form.body)).not.toContain(secret('notes', f));
    expect(JSON.stringify(form.body)).not.toContain(secret('link', f));
    const elsewhere = ok(await call('doors.recordedElsewhere', 'sam', { params: params(e), body: { location: 'My shelf', reason: 'Mine.', expectedVersion: 1 } }));
    noStaff(elsewhere.body);
    expect(JSON.stringify(elsewhere.body)).not.toContain(secret('place', e));
    const issued = ok(await call('doors.issue', 'sam', { params: params(d), body: { expectedSeq: 1 } }), 201);
    expect(JSON.stringify(issued.body.requirement)).not.toContain('Dana Cho');
    noStaff(issued.body.requirement);

    // Work that staff waived: the refusal says it is waived, not why.
    const refused = await call('doors.saveAnswers', 'sam', { params: params(), body: { requirementId: w, answers: { [`door.${w}`]: 'x' }, baseRevs: {} } });
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).not.toContain(secret('waiver', w));
    // Staff are told the reason as before.
    const staffRefused = await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: w, answers: { [`door.${w}`]: 'x' }, baseRevs: {} } });
    expect(JSON.stringify(staffRefused.body)).toContain(secret('waiver', w));
  });

  it('an AI draft decision by the owner returns only revisions and their own suggestion; staff typing does not show in its revisions', async () => {
    const { rt, call, params, agg } = await setup();
    const id = ids('o', 'nothing', true);
    const q = `door.${id}`;
    const staffId = ids('q', 'nothing', false);
    const jobId = 'OWNERJOB0000000000000000001';
    const sid = makeSuggestionId(jobId, 1);
    await rt.deps.aiJobs.createJob({ id: jobId, submissionId: agg.id, task: 'doorDraft', domain: 'security', status: 'succeeded', requestedBy: 'oid-sam', createdAt: '2026-01-05T09:00:00.000Z' });
    await rt.deps.aiSuggestions.putMany([{ id: sid, submissionId: agg.id, jobId, task: 'doorDraft', payload: { questionId: q, value: 'A made-up draft.', quote: 'made up', requirementId: id }, verified: true }]);
    ok(await call('doors.saveAnswers', 'bea', { params: params(), body: { requirementId: staffId, answers: { [`door.${staffId}`]: 'Staff-uncommitted' }, baseRevs: {} } }));
    // Staff typing on another requirement does not move anything the owner holds, so deciding is no conflict.
    const done = ok(await call('doors.aiDecide', 'sam', { params: { ...params(id), sid }, body: { decision: 'accept', baseRev: 0 } }));
    expect(done.body.answerRevs).toEqual({ [q]: 1 });
    expect(JSON.stringify(done.body)).not.toContain('Staff-uncommitted');
    noStaff(done.body);
  });
});
