import { beforeEach, describe, expect, it } from 'vitest';
import { PERSONAS, type Persona } from '@intake/shared/policy/matrix';
import { baAnswers, inAssessment, makeWorld, ok, PEOPLE_WS, readyForDomains, submitRequest, transition, versionOf, type World } from './world.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});

const stageOf = async (id: string): Promise<string> => (await w.rt.deps.submissionReader.load(id))!.stage;
const events = async (id: string) => (await w.rt.deps.submissionReader.history(id, { staff: true })).items;
const undo = (id: string, who: string, body: Record<string, unknown>) => w.call('workspace.undo', who, { params: { id }, body });

describe('BA steps through the transition route', () => {
  it('disqualify needs a reason, records it for the submitter, and closes the request', async () => {
    const { id } = await submitRequest(w, 'sam');
    const none = await transition(w, id, 'bea', 'disqualify');
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe('REASON_REQUIRED');
    const r = ok(await transition(w, id, 'bea', 'disqualify', { reason: 'An existing service already does this.' }));
    expect(r.body).toMatchObject({ fromStage: 'triage', toStage: 'disqualified' });
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.extra['disqualification']).toMatchObject({ reason: 'An existing service already does this.', by: { name: 'Bea Lin' } });
    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(view.disqualification).toMatchObject({ reason: 'An existing service already does this.' });
    expect(view.stage.id).toBe('disqualified');
  });

  it('"start assessment" needs round 2 complete, computes routing, and moves the request to assessment', async () => {
    const { id } = await submitRequest(w, 'sam');
    const blocked = await transition(w, id, 'bea', 'startAssessment');
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(blocked.body.error.blockedBy.length).toBeGreaterThan(0);
    const aid = await inAssessment(w);
    const stored = (await w.rt.deps.submissionReader.load(aid))!;
    expect(stored.stage).toBe('assessment');
    expect(stored.extra['routing']).toMatchObject({ results: expect.any(Array), computedAt: expect.any(String) });
    expect((await w.rt.deps.submissionReader.listByStage('innovation', 'assessment')).items.map((i) => i.id)).toContain(aid);
  });

  it('"ask for more information" (request information) works from triage and from assessment, and answering returns it to where it was', async () => {
    const aid = await inAssessment(w);
    ok(await transition(w, aid, 'bea', 'requestInfo', { reason: 'Which clinics?' }));
    expect(await stageOf(aid)).toBe('moreInfo');
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id: aid }, body: { viewId: 'infoResponse', answers: { 'info.response': 'The north clinics.' }, expectedVersion: await versionOf(w, aid) } }));
    ok(await transition(w, aid, 'sam', 'respondInfo'));
    expect(await stageOf(aid)).toBe('assessment');
  });

  it('R5: the reply is blocked while a round 1 answer is blank, and the reply screen\'s actions name it', async () => {
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'Please check the title.' }));
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'infoResponse', answers: { 'info.response': 'Done.' }, expectedVersion: await versionOf(w, id) } }));
    const saved = ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.title': null }, expectedVersion: await versionOf(w, id) } }));
    const action = (saved.body.actions as { transitionId: string; allowed: boolean; reasons: string[] }[]).find((a) => a.transitionId === 'respondInfo')!;
    expect(action.allowed).toBe(false);
    expect(action.reasons.join(' ')).toMatch(/title/i);
    const refused = await transition(w, id, 'sam', 'respondInfo');
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(refused.body.error.blockedBy.join(' ')).toMatch(/title/i);
    expect(await stageOf(id)).toBe('moreInfo');
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: { 'basics.title': 'A title again' }, expectedVersion: await versionOf(w, id) } }));
    ok(await transition(w, id, 'sam', 'respondInfo'));
    expect(await stageOf(id)).toBe('triage');
  });

  it('"back to triage" needs a reason and only works from assessment', async () => {
    const { id } = await submitRequest(w, 'sam');
    const wrong = await transition(w, id, 'bea', 'backToTriage', { reason: 'x' });
    expect(wrong.status).toBe(409);
    expect(wrong.body.error.code).toBe('WRONG_STAGE');
    const aid = await inAssessment(w);
    expect((await transition(w, aid, 'bea', 'backToTriage')).body.error.code).toBe('REASON_REQUIRED');
    ok(await transition(w, aid, 'bea', 'backToTriage', { reason: 'Round 2 answers need a second look.' }));
    expect(await stageOf(aid)).toBe('triage');
  });

  it('the domain review and governance steps are served now (T21): sending to governance before anyone signed is a 409 with reasons', async () => {
    const id = await readyForDomains(w);
    ok(await transition(w, id, 'bea', 'sendToDomains'));
    const r = await transition(w, id, 'bea', 'toGovernance');
    expect(r.status).toBe(409);
    expect(r.body.error.blockedBy.join(' ')).toMatch(/has not signed off yet/);
  });

  it('a BA step on a request the BA may not change is refused with reasons: wrong stage 409, wrong person 403, no one 401', async () => {
    const { id, version } = await submitRequest(w, 'sam');
    const body = { transitionId: 'sendToDomains', expectedVersion: version };
    expect((await w.call('submissions.transition', undefined, { params: { id }, body })).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana', 'mo']) expect((await w.call('submissions.transition', who, { params: { id }, body })).status).toBe(403);
    const wrongStage = await w.call('submissions.transition', 'bea', { params: { id }, body });
    expect(wrongStage.status).toBe(409);
    expect(wrongStage.body.error).toMatchObject({ code: 'WRONG_STAGE', blockedBy: [expect.stringContaining('not available')] });
  });

  it('concurrent steps on one version: exactly one succeeds, for every newly served step', async () => {
    const cases: [string, () => Promise<string>, string][] = [
      ['disqualify', async () => (await submitRequest(w, 'sam')).id, 'Duplicate.'],
      ['startAssessment', async () => {
        const { id } = await submitRequest(w, 'sam');
        await baAnswers(w, id, 'round2', 'bea', {}, []);
        return id;
      }, ''],
    ];
    for (const [step, make, reason] of cases) {
      const id = await make();
      const v = await versionOf(w, id);
      const rs = await Promise.all((['bea', 'ana', 'ada'] as const).map((who) => w.call('submissions.transition', who, { params: { id }, body: { transitionId: step, expectedVersion: v, ...(reason ? { reason } : {}) } })));
      expect(rs.map((r) => r.status).sort(), step).toEqual([200, 409, 409]);
    }
  });

  it('an assignment and a step racing on one version: exactly one succeeds', async () => {
    const { id, version } = await submitRequest(w, 'sam');
    const [a, b] = await Promise.all([
      w.call('workspace.assign', 'ana', { params: { id }, body: { oid: PEOPLE_WS['ana']!.oid, expectedVersion: version } }),
      w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'requestInfo', reason: 'Which unit?', expectedVersion: version } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  it('every newly served step answers every persona the way the matrix says (401 / 403 / 409 with reasons)', async () => {
    const steps = ['startAssessment', 'backToTriage', 'disqualify', 'sendToDomains', 'requestInfo'];
    const personas: Record<Exclude<Persona, 'unauthenticated'>, string> = { submitterOwn: 'sam', submitterOther: 'jamie', ba: 'bea', reviewerOwnDomain: 'dana', reviewerOtherDomain: 'lena', admin: 'ada' };
    for (const step of steps) {
      for (const persona of PERSONAS) {
        // A fresh request in a stage the step cannot start from, owned by Sam, so staff get 409.
        const { id, version } = await submitRequest(w, 'sam');
        const wrongStage = step === 'startAssessment' || step === 'disqualify' || step === 'requestInfo' ? undefined : true;
        void wrongStage;
        const res = await w.call('submissions.transition', persona === 'unauthenticated' ? undefined : personas[persona], { params: { id }, body: { transitionId: step, expectedVersion: version, reason: 'A reason.' } });
        const label = `${step} as ${persona}`;
        if (persona === 'unauthenticated') expect(res.status, label).toBe(401);
        else if (persona === 'ba' || persona === 'admin') {
          // Allowed by role: either it runs, or the engine refuses with reasons (409), never a 403.
          expect([200, 409], label).toContain(res.status);
          if (res.status === 409) expect(res.body.error.blockedBy.length, label).toBeGreaterThan(0);
        } else expect(res.status, label).toBe(403);
      }
    }
  });
});

describe('undo (D-26)', () => {
  it('a BA can undo their own disqualify once, with a reason: the stage comes back and the reason is gone from the submitter', async () => {
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Looks like a duplicate.' }));
    const view = ok(await w.call('workspace.view', 'bea', { params: { id } })).body;
    expect(view.undo).toMatchObject({ available: true, transitionId: 'disqualify', label: 'Disqualify' });
    const r = ok(await undo(id, 'bea', { reason: 'It is not a duplicate after all.', expectedVersion: await versionOf(w, id) }));
    expect(r.body).toMatchObject({ undoneTransitionId: 'disqualify', fromStage: 'disqualified', toStage: 'triage' });
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.stage).toBe('triage');
    expect(stored.extra['disqualification']).toBeUndefined();
    expect((await events(id)).filter((e) => e.action === 'undo')).toHaveLength(1);
    expect(r.body.submission.audience).toBe('staff');
    const sam = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(sam.disqualification).toBeUndefined();
    expect(sam.stage.id).toBe('triage');
  });

  it('works once: a second undo is refused because the last event is now the undo itself', async () => {
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Duplicate.' }));
    ok(await undo(id, 'bea', { reason: 'Mistake.', expectedVersion: await versionOf(w, id) }));
    const again = await undo(id, 'bea', { reason: 'Again.', expectedVersion: await versionOf(w, id) });
    expect(again.status).toBe(409);
    expect(again.body.error.blockedBy.length).toBeGreaterThan(0);
    expect(ok(await w.call('workspace.view', 'bea', { params: { id } })).body.undo.available).toBe(false);
  });

  it('is refused after the next event on the request, by anyone', async () => {
    const aid = await inAssessment(w);
    // startAssessment was the last step; one more event (an assignment) closes the window.
    ok(await w.call('workspace.assign', 'bea', { params: { id: aid }, body: { oid: PEOPLE_WS['bea']!.oid, expectedVersion: await versionOf(w, aid) } }));
    const r = await undo(aid, 'bea', { reason: 'Changed my mind.', expectedVersion: await versionOf(w, aid) });
    expect(r.status).toBe(409);
    expect(r.body.error.blockedBy.join(' ')).toMatch(/cannot be undone|no longer be undone/);
    expect(await stageOf(aid)).toBe('assessment');
  });

  it('start assessment can be undone while nothing else happened: back to triage, with the earlier routing restored', async () => {
    const aid = await inAssessment(w);
    const before = (await w.rt.deps.submissionReader.load(aid))!;
    expect(before.extra['routing']).toBeDefined();
    ok(await undo(aid, 'bea', { reason: 'Round 2 was not finished.', expectedVersion: before.version }));
    const after = (await w.rt.deps.submissionReader.load(aid))!;
    expect(after.stage).toBe('triage');
    expect(after.extra['routing']).toBeUndefined();
  });

  it('requesting information can be undone: the request comes back and the question to the submitter is withdrawn', async () => {
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'Which unit?' }));
    ok(await undo(id, 'bea', { reason: 'I found it in the notes.', expectedVersion: await versionOf(w, id) }));
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.stage).toBe('triage');
    expect(stored.extra['infoRequest']).toBeUndefined();
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.infoRequest).toBeUndefined();
  });

  it('R13: undoing a second request for information puts the first one back, not nothing', async () => {
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'FIRST question', askedQuestionIds: ['basics.title'] }));
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'infoResponse', answers: { 'info.response': 'An answer.' }, expectedVersion: await versionOf(w, id) } }));
    ok(await transition(w, id, 'sam', 'respondInfo'));
    ok(await transition(w, id, 'bea', 'requestInfo', { reason: 'SECOND question, by mistake', askedQuestionIds: [] }));
    expect(((await w.rt.deps.submissionReader.load(id))!.extra['infoRequest'] as { message: string }).message).toBe('SECOND question, by mistake');
    ok(await undo(id, 'bea', { reason: 'Mistake.', expectedVersion: await versionOf(w, id) }));
    const stored = (await w.rt.deps.submissionReader.load(id))!;
    expect(stored.stage).toBe('triage');
    expect(stored.extra['infoRequest']).toMatchObject({ message: 'FIRST question', askedQuestionIds: ['basics.title'] });
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.infoRequest).toMatchObject({ message: 'FIRST question' });
  });

  it('needs a reason (409 REASON_REQUIRED) and the same person: another BA gets 409, not 403', async () => {
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Duplicate.' }));
    const v = await versionOf(w, id);
    const none = await undo(id, 'bea', { reason: '  ', expectedVersion: v });
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe('REASON_REQUIRED');
    const other = await undo(id, 'ana', { reason: 'I disagree.', expectedVersion: v });
    expect(other.status).toBe(409);
    expect(other.body.error.blockedBy.join(' ')).toMatch(/person who made this change/);
    expect(await stageOf(id)).toBe('disqualified');
  });

  it('a step that is not undoable (back to triage) cannot be undone; a stale version is 409', async () => {
    const aid = await inAssessment(w);
    ok(await transition(w, aid, 'bea', 'backToTriage', { reason: 'Second look.' }));
    expect((await undo(aid, 'bea', { reason: 'Undo.', expectedVersion: await versionOf(w, aid) })).status).toBe(409);
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Dup.' }));
    expect((await undo(id, 'bea', { reason: 'Undo.', expectedVersion: 1 })).status).toBe(409);
  });

  it('an admin can undo their own step; submitters and reviewers get 403; no person 401; unknown request 404', async () => {
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'ada', 'disqualify', { reason: 'Out of scope.' }));
    const body = { reason: 'Reversing.', expectedVersion: await versionOf(w, id) };
    expect((await undo(id, 'sam', body)).status).toBe(403);
    expect((await undo(id, 'dana', body)).status).toBe(403);
    expect((await w.call('workspace.undo', undefined, { params: { id }, body })).status).toBe(401);
    expect((await undo('NOPE', 'ada', body)).status).toBe(404);
    expect((await undo(id, 'ada', body)).status).toBe(200);
  });

  it('two BAs undoing at once: exactly one succeeds', async () => {
    const { id } = await submitRequest(w, 'sam');
    ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Dup.' }));
    const v = await versionOf(w, id);
    const rs = await Promise.all([undo(id, 'bea', { reason: 'One.', expectedVersion: v }), undo(id, 'bea', { reason: 'Two.', expectedVersion: v })]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});
