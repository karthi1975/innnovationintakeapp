// D11 gaps, through the real routes: what the attachment list says a person may do, the review version on a queue row, the labels of
// a recorded decision for the submitter, and the help text of a sent follow-up.
import { describe, expect, it } from 'vitest';
import { makeAttachmentWorld, uploadFile } from '../attachments/world.ts';
import { PEOPLE_RV, ask, inDomainReview, inGovernance, inTriage, makeStaffWorld, ok, versionOf } from './staffWorld.ts';

describe('the attachment list says what the caller may do', () => {
  it('canAdd for the list, canRemove and reasonRequired per file, all from the policy', async () => {
    const w = await makeAttachmentWorld();
    const up = await uploadFile(w, 'bea', w.review, 'b.txt', 20);
    expect(up.completed?.status).toBe(200);
    const asOwner = ok(await w.call('attachments.list', 'sam', { params: { id: w.review } })).body;
    // The owner cannot add while the request is with reviewers, and removes only what is theirs without a reason.
    expect(asOwner.canAdd).toBe(false);
    const asBa = ok(await w.call('attachments.list', 'bea', { params: { id: w.review } })).body;
    expect(asBa.canAdd).toBe(true);
    expect(asBa.items.length).toBeGreaterThan(0);
    for (const f of asBa.items) expect(f).toMatchObject({ canRemove: true, reasonRequired: true });
    const draft = ok(await w.call('attachments.list', 'sam', { params: { id: w.draft } })).body;
    expect(draft.canAdd).toBe(true);
    const mine = await uploadFile(w, 'sam', w.draft, 'c.txt', 20);
    expect(mine.completed?.status).toBe(200);
    const after = ok(await w.call('attachments.list', 'sam', { params: { id: w.draft } })).body;
    expect(after.items[0]).toMatchObject({ canRemove: true, reasonRequired: false });
  });

  it('canAdd is false when uploads are off', async () => {
    const w = await makeAttachmentWorld({ attachmentsAvailable: false });
    expect(ok(await w.call('attachments.list', 'bea', { params: { id: w.review } })).body.canAdd).toBe(false);
  });
});

describe('a queue row carries the review version', () => {
  it('so "Assign to me" needs no extra read', async () => {
    const w = await makeStaffWorld();
    const id = await inDomainReview(w);
    const row = (await w.call('review.queue', 'dana', { params: { typeId: 'innovation', domain: 'security' } })).body.items.find((i: { id: string }) => i.id === id);
    expect(row.version).toBe(0);
    ok(await w.call('review.assign', 'dana', { params: { id, domain: 'security' }, body: { oid: PEOPLE_RV['dana']!.oid, expectedVersion: row.version } }));
    const next = (await w.call('review.queue', 'dana', { params: { typeId: 'innovation', domain: 'security' } })).body.items.find((i: { id: string }) => i.id === id);
    expect(next.version).toBe(1);
  });
});

describe('the submitter sees the labels of a recorded decision', () => {
  it('each decision field comes with its question label and, for a choice, its option labels', async () => {
    const w = await makeStaffWorld();
    const id = await inGovernance(w);
    ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'governanceDecision', answers: { 'gov.decision': 'furtherInvestigation', 'gov.date': '2026-03-31' }, expectedVersion: await versionOf(w, id) } }));
    ok(await w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'recordDecision', expectedVersion: await versionOf(w, id) } }));
    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(view.decision.answers['gov.decision']).toBe('furtherInvestigation');
    const decision = view.decision.fields.find((f: { id: string }) => f.id === 'gov.decision');
    expect(decision.label).toEqual(expect.any(String));
    expect(decision.options.map((o: { id: string; label: string }) => [o.id, o.label])).toEqual([
      ['approved', 'Approved'],
      ['declined', 'Declined'],
      ['deferred', 'Deferred'],
      ['furtherInvestigation', 'Needs further investigation'],
    ]);
    expect(view.decision.fields.map((f: { id: string }) => f.id)).toEqual(expect.arrayContaining(['gov.decision', 'gov.date']));
    expect(view.decision.fields.map((f: { id: string }) => f.id)).not.toContain('gov.conditions');
    expect(view.decision.fields.every((f: { label: string }) => f.label.length > 0)).toBe(true);
  });
});

describe('a sent follow-up carries its help text to the submitter', () => {
  it('help appears once sent, and rationale never does', async () => {
    const w = await makeStaffWorld();
    const id = await inTriage(w);
    ok(await ask(w, id, 'bea', 'followUps'), 202);
    const list = ok(await w.call('followUps.list', 'bea', { params: { id } })).body;
    const first = list.proposals[0];
    const done = ok(await w.call('followUps.decide', 'bea', { params: { id, sid: first.suggestionId }, body: { decision: 'accept', expectedVersion: await versionOf(w, id) } }));
    const fu = done.body.followUps[0];
    ok(await w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'requestInfo', reason: 'Please answer.', followUpIds: [fu.id], expectedVersion: await versionOf(w, id) } }));
    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(view.infoRequest.followUps[0].help).toBe('Name the first clinics.');
    expect(JSON.stringify(view)).not.toContain('The scope is unclear');
  });
});
