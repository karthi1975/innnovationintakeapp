import { beforeEach, describe, expect, it } from 'vitest';
import { baAnswers, makeWorld, ok, submitRequest, transition, versionOf, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

const carriedOf = async (id: string, who = 'bea') => (ok(await w.call('workspace.view', who, { params: { id } })).body.carried as { targetId: string; status: string; suggested?: unknown; sourceId: string; viewId: string; confirmed?: { by: string; carriedFrom?: unknown } }[]);
const AI = { 'basics.usesAI': true, 'basics.aiPurpose': 'It would sort incoming messages by topic.' } as const;
const PHI = { 'basics.involvesPHI': true, 'basics.phiDetail': 'Appointment times; only the clinic staff would see them.' } as const;
const submitterView = async (id: string, who = 'sam') => ok(await w.call('submissions.get', who, { params: { id } })).body.view;

describe('carry-forward (D-13, D-32)', () => {
  it('proposes the round 1 answers for the BA to confirm: "uses AI" and "involves PHI" carry into the later questions', async () => {
    const { id } = await submitRequest(w, 'sam', { ...AI, ...PHI });
    const carried = await carriedOf(id);
    const byTarget = new Map(carried.map((c) => [c.targetId, c]));
    expect([...byTarget.keys()].sort()).toEqual(['fact.newNonPublicDataAccess', 'fact.usesAI', 'risk.aiReliance', 'sec.phi']);
    expect(byTarget.get('fact.usesAI')).toMatchObject({ status: 'suggested', suggested: true, sourceId: 'basics.usesAI', viewId: 'round2', targetLabel: expect.any(String), note: expect.any(String) });
    // PHI = yes pre-fills the data-access routing fact as a proposal (D-32).
    expect(byTarget.get('fact.newNonPublicDataAccess')).toMatchObject({ status: 'suggested', suggested: true, sourceId: 'basics.involvesPHI' });
    // D-54: yes from the parent AND the description from the follow-up.
    expect(byTarget.get('sec.phi')).toMatchObject({ suggested: { value: true, describe: PHI['basics.phiDetail'] } });
    expect(byTarget.get('risk.aiReliance')).toMatchObject({ viewId: 'round3', suggested: { value: true, describe: AI['basics.aiPurpose'] } });
  });

  it('a hidden follow-up is not carried: with the answer No only "no" is proposed, even if text was typed while it was Yes (D-54)', async () => {
    const { id } = await submitRequest(w, 'sam', { 'basics.usesAI': false, 'basics.aiPurpose': 'Typed while it was Yes.', 'basics.involvesPHI': false });
    const byTarget = new Map((await carriedOf(id)).map((c) => [c.targetId, c]));
    expect(byTarget.get('risk.aiReliance')).toMatchObject({ suggested: { value: false } });
    expect(byTarget.get('risk.aiReliance')?.suggested).not.toHaveProperty('describe');
  });

  it('confirming the described value stores it with what it was carried from, including the follow-up text; a later change of that text is told as "sourceChanged" (D-54)', async () => {
    const { id } = await submitRequest(w, 'sam', { ...AI });
    // Round 3 can only be confirmed once the request is in assessment; the BA starts it.
    await baAnswers(w, id, 'round2', 'bea', {}, ['fact.usesAI']);
    ok(await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round2', questionIds: ['fact.usesAI'], expectedVersion: await versionOf(w, id) } }));
    ok(await transition(w, id, 'bea', 'startAssessment'));
    ok(await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round3', questionIds: ['risk.aiReliance'], expectedVersion: await versionOf(w, id) } }));
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.answers['risk.aiReliance']).toEqual({ value: true, describe: AI['basics.aiPurpose'] });
    expect((stored.extra['answerMeta'] as Record<string, unknown>)['risk.aiReliance']).toMatchObject({ source: 'carriedConfirmed', carriedFrom: true, carriedDescribeFrom: AI['basics.aiPurpose'] });
    expect((await carriedOf(id)).find((c) => c.targetId === 'risk.aiReliance')).toMatchObject({ status: 'confirmed' });
    // The person who submitted rewords what the AI would do, while the request is back with them.
    ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'Please recheck what the AI does.' }));
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.aiPurpose': 'It would only draft replies; staff send them.' }, expectedVersion: await versionOf(w, id) } }));
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'infoResponse', answers: { 'info.response': 'Reworded.' }, expectedVersion: await versionOf(w, id) } }));
    ok(await transition(w, id, 'sam', 'respondInfo'));
    const after = (await carriedOf(id)).find((c) => c.targetId === 'risk.aiReliance');
    expect(after).toMatchObject({ status: 'sourceChanged', suggested: { value: true, describe: 'It would only draft replies; staff send them.' } });
    // Confirming again keeps the analyst's answer and refreshes what it was carried from.
    ok(await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round3', questionIds: ['risk.aiReliance'], expectedVersion: await versionOf(w, id) } }));
    expect((await carriedOf(id)).find((c) => c.targetId === 'risk.aiReliance')).toMatchObject({ status: 'confirmed' });
    const meta = ((await w.rt.deps.submissionReader.load(id))!.extra['answerMeta'] as Record<string, unknown>)['risk.aiReliance'];
    expect(meta).toMatchObject({ carriedDescribeFrom: 'It would only draft replies; staff send them.' });
  });

  it('PHI = no proposes nothing for the data-access fact', async () => {
    const { id } = await submitRequest(w, 'sam', { 'basics.usesAI': false, 'basics.involvesPHI': false });
    const carried = await carriedOf(id);
    expect(carried.find((c) => c.targetId === 'fact.newNonPublicDataAccess')).toBeUndefined();
    expect(carried.find((c) => c.targetId === 'fact.usesAI')).toMatchObject({ suggested: false });
  });

  it('an unconfirmed carried value is not an answer: round 2 stays incomplete and routing ignores it', async () => {
    const { id } = await submitRequest(w, 'sam', { ...PHI });
    await baAnswers(w, id, 'round2', 'bea', {}, ['fact.newNonPublicDataAccess']);
    const blocked = await transition(w, id, 'bea', 'startAssessment');
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(blocked.body.error.blockedBy.join(' ')).toMatch(/non-public data/);
    const preview = ok(await w.call('workspace.routingPreview', 'bea', { params: { id } })).body;
    expect(preview.rows.find((r: { domain: string }) => r.domain === 'data')).toMatchObject({ computed: 'undetermined', routed: null });
    expect(preview.carriedFacts.map((c: { targetId: string }) => c.targetId)).toContain('fact.newNonPublicDataAccess');
  });

  it('confirming stores the value, what it was carried from, who and when; the submitter sees it at once; one history event', async () => {
    const { id } = await submitRequest(w, 'sam', { ...AI, ...PHI });
    const r = ok(await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round2', questionIds: ['fact.usesAI', 'fact.newNonPublicDataAccess'], expectedVersion: await versionOf(w, id) } }));
    expect(r.body.confirmedQuestionIds).toEqual(['fact.usesAI', 'fact.newNonPublicDataAccess']);
    expect(r.body.carried.find((c: { targetId: string }) => c.targetId === 'fact.usesAI')).toMatchObject({ status: 'confirmed', confirmed: { by: 'Bea Lin', carriedFrom: true } });
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.answers['fact.usesAI']).toBe(true);
    const meta = (stored.extra['answerMeta'] as Record<string, unknown>)['fact.usesAI'];
    expect(meta).toMatchObject({ source: 'carriedConfirmed', carriedFrom: true, carriedFromQuestionId: 'basics.usesAI', confirmedBy: 'Bea Lin' });
    expect(meta).not.toHaveProperty('pendingPublish');
    expect(r.body.version).toBe(stored.version);
    const events = (await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'carriedConfirmed');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ visibility: 'staff', detail: { viewId: 'round2', questionIds: ['fact.usesAI', 'fact.newNonPublicDataAccess'] } });
    expect((await submitterView(id)).answers['fact.usesAI']).toMatchObject({ value: true });
    // The confirmed value now counts as an answer (and routes).
    const preview = ok(await w.call('workspace.routingPreview', 'bea', { params: { id } })).body;
    expect(preview.rows.find((r2: { domain: string }) => r2.domain === 'data')).toMatchObject({ computed: 'routed', routed: true });
  });

  it('refuses a question with nothing to confirm (400 names it) and one that is not on the view', async () => {
    const { id } = await submitRequest(w, 'sam', { 'basics.involvesPHI': false });
    const none = await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round2', questionIds: ['fact.newNonPublicDataAccess'], expectedVersion: await versionOf(w, id) } });
    expect(none.status).toBe(400);
    expect(none.body.error.fieldErrors).toHaveProperty(['fact.newNonPublicDataAccess']);
    const wrongView = await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round2', questionIds: ['risk.aiReliance'], expectedVersion: await versionOf(w, id) } });
    expect(wrongView.status).toBe(400);
    expect(wrongView.body.error.fieldErrors).toHaveProperty(['risk.aiReliance']);
    expect((await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'nope', questionIds: ['x'], expectedVersion: await versionOf(w, id) } })).status).toBe(400);
  });

  it('a view the stage does not allow editing is 409; a stale version is 409; the same value cannot be confirmed twice', async () => {
    const { id } = await submitRequest(w, 'sam', { ...AI });
    const early = await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round3', questionIds: ['risk.aiReliance'], expectedVersion: await versionOf(w, id) } });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('WRONG_STAGE');
    expect((await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round2', questionIds: ['fact.usesAI'], expectedVersion: 1 } })).status).toBe(409);
    const body = { viewId: 'round2', questionIds: ['fact.usesAI'], expectedVersion: await versionOf(w, id) };
    ok(await w.call('workspace.confirmCarried', 'bea', { params: { id }, body }));
    expect((await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { ...body, expectedVersion: await versionOf(w, id) } })).status).toBe(400);
  });

  it('when the round 1 answer changes after confirming, the BA is told ("sourceChanged"); confirming again keeps the BA\'s answer and refreshes what it was carried from', async () => {
    const { id } = await submitRequest(w, 'sam', { ...AI });
    ok(await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round2', questionIds: ['fact.usesAI'], expectedVersion: await versionOf(w, id) } }));
    // The analyst asks a question; Sam changes his round 1 answer and sends it back.
    ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'Please recheck the AI answer.' }));
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.usesAI': false }, expectedVersion: await versionOf(w, id) } }));
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'infoResponse', answers: { 'info.response': 'Rechecked: no AI.' }, expectedVersion: await versionOf(w, id) } }));
    ok(await transition(w, id, 'sam', 'respondInfo'));
    const after = await carriedOf(id);
    expect(after.find((c) => c.targetId === 'fact.usesAI')).toMatchObject({ status: 'sourceChanged', suggested: false });
    const again = ok(await w.call('workspace.confirmCarried', 'bea', { params: { id }, body: { viewId: 'round2', questionIds: ['fact.usesAI'], expectedVersion: await versionOf(w, id) } }));
    const item = again.body.carried.find((c: { targetId: string }) => c.targetId === 'fact.usesAI');
    expect(item).toMatchObject({ status: 'confirmed', confirmed: { carriedFrom: false } });
    expect((await w.rt.deps.submissionReader.load(id))!.answers['fact.usesAI']).toBe(true);
  });

  it('401 without a person; 403 for submitters (owner too) and reviewers', async () => {
    const { id } = await submitRequest(w, 'sam', { ...AI });
    const p = { params: { id }, body: { viewId: 'round2', questionIds: ['fact.usesAI'], expectedVersion: 2 } };
    expect((await w.call('workspace.confirmCarried', undefined, p)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana']) expect((await w.call('workspace.confirmCarried', who, p)).status).toBe(403);
    expect((await w.call('workspace.view', 'sam', { params: { id } })).status).toBe(403);
  });
});

describe('BA answers stay private until committed (D-25, D-41)', () => {
  it('typing in progress (commit:false) is not in the submitter projection and is listed as not yet visible; commit:true (blur or "Mark answered") publishes it', async () => {
    const { id } = await submitRequest(w, 'sam');
    const probe = w.def.views.find((v) => v.id === 'round2')!.questionIds.find((x) => w.def.questions.find((qq) => qq.id === x)?.type === 'longText')!;
    const draft = ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round2', answers: { [probe]: 'Typing in progress' }, commit: false, expectedVersion: await versionOf(w, id) } }));
    expect(draft.status).toBe(200);
    expect((await submitterView(id)).answers[probe]).toBeUndefined();
    expect(ok(await w.call('workspace.view', 'bea', { params: { id } })).body.pendingPublish).toEqual([probe]);
    // The BA still sees it.
    expect(((await w.call('submissions.get', 'bea', { params: { id } })).body.submission.answers as Record<string, unknown>)[probe]).toBe('Typing in progress');
    ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round2', answers: { [probe]: 'Typing in progress, done' }, commit: true, expectedVersion: await versionOf(w, id) } }));
    expect((await submitterView(id)).answers[probe]).toMatchObject({ value: 'Typing in progress, done' });
    expect(ok(await w.call('workspace.view', 'bea', { params: { id } })).body.pendingPublish).toEqual([]);
  });
  it('"Mark answered" publishes an answer already saved privately, with unchanged values: version bumps, one history event, answer visible (B1)', async () => {
    const { id } = await submitRequest(w, 'sam');
    const probe = w.def.views.find((v) => v.id === 'round2')!.questionIds.find((x) => w.def.questions.find((qq) => qq.id === x)?.type === 'longText')!;
    ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round2', answers: { [probe]: 'Saved privately' }, commit: false, expectedVersion: await versionOf(w, id) } }));
    expect((await submitterView(id)).answers[probe]).toBeUndefined();
    const before = await versionOf(w, id);
    const eventsBefore = (await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'answersSaved').length;
    const r = ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round2', answers: { [probe]: 'Saved privately' }, commit: true, expectedVersion: before } }));
    expect(r.body.version).toBe(before + 1);
    expect(r.body.savedQuestionIds).toEqual([probe]);
    expect((await submitterView(id)).answers[probe]).toMatchObject({ value: 'Saved privately' });
    expect(ok(await w.call('workspace.view', 'bea', { params: { id } })).body.pendingPublish).toEqual([]);
    expect((await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'answersSaved')).toHaveLength(eventsBefore + 1);
    // Nothing pending and nothing changed: still a no-op.
    const again = ok(await w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round2', answers: { [probe]: 'Saved privately' }, commit: true, expectedVersion: before + 1 } }));
    expect(again.body).toMatchObject({ version: before + 1, savedQuestionIds: [] });
  });
});
