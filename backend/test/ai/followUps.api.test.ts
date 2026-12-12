// T23, followUps, through the real routes: the AI proposes, the analyst approves, edits or rejects, and sending is "ask for more
// information". No route creates a follow-up without an AI proposal; the submitter sees only what was sent, answers it (or says they
// cannot), and "send my answers" waits for every sent follow-up. Answers live under `fu.*`; the definition's version never moves.
import { describe, expect, it } from 'vitest';
import { FOLLOW_UP_TYPES } from '@intake/shared/api/followUps';
import { ROUTE_MANIFEST } from '../../src/http/routes.manifest.ts';
import { ANSWER_MARKER, answerLines, ask, goodFollowUps, inAssessmentStage, inDomainReview, inTriage, makeStaffWorld, ok, quoteOf, suggestionsOf, versionOf, type StaffWorld } from './staffWorld.ts';

const list = async (w: StaffWorld, id: string, who = 'bea') => ok(await w.call('followUps.list', who, { params: { id } })).body;
const decide = async (w: StaffWorld, id: string, who: string | undefined, sid: string, body: Record<string, unknown>) =>
  w.call('followUps.decide', who, { params: { id, sid }, body: { expectedVersion: await versionOf(w, id), ...body } });

/** Triage, the model run once. */
async function proposed(over: Parameters<typeof makeStaffWorld>[0] = {}) {
  const w = await makeStaffWorld(over);
  const id = await inTriage(w);
  ok(await ask(w, id, 'bea', 'followUps'), 202);
  return { w, id };
}

/** The first proposal approved as it is. */
async function approvedOne(over: Parameters<typeof makeStaffWorld>[0] = {}) {
  const { w, id } = await proposed(over);
  const view = await list(w, id);
  const done = ok(await decide(w, id, 'bea', view.proposals[0].suggestionId, { decision: 'accept' }));
  return { w, id, followUp: done.body.followUps[0] as { id: string } };
}

const send = async (w: StaffWorld, id: string, followUpIds: string[], who = 'bea') =>
  w.call('submissions.transition', who, { params: { id }, body: { transitionId: 'requestInfo', reason: 'A few things are unclear.', followUpIds, expectedVersion: await versionOf(w, id) } });

describe('who may ask for follow-up proposals', () => {
  it('401 for no one, 403 for the owner, another submitter and reviewers, 202 for a BA and an admin', async () => {
    const w = await makeStaffWorld();
    const id = await inTriage(w);
    const req = (who: string | undefined) => w.call('ai.requestJob', who, { params: { id }, body: { task: 'followUps' } });
    expect((await req(undefined)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana', 'lena']) expect((await req(who)).status, who).toBe(403);
    expect(w.fake.requests).toHaveLength(0);
    expect((await req('bea')).status).toBe(202);
    await w.rt.queue.idle();
    expect((await req('ada')).status).toBe(202);
    await w.rt.queue.idle();
  });

  it('works in triage and assessment, is 409 WRONG_STAGE in domain review, and the model is not called', async () => {
    const w = await makeStaffWorld();
    const assessing = await inAssessmentStage(w);
    ok(await ask(w, assessing, 'bea', 'followUps'), 202);
    expect(w.fake.requests).toHaveLength(1);
    const reviewing = await inDomainReview(w);
    const r = await w.call('ai.requestJob', 'bea', { params: { id: reviewing }, body: { task: 'followUps' } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('WRONG_STAGE');
    expect(w.fake.requests).toHaveLength(1);
  });
});

describe('what the AI may propose', () => {
  it('at most maxItems, registered field types only, each with an evidence quote found in the request; the rest is dropped and counted', async () => {
    const question = (r: Parameters<typeof goodFollowUps>[0], i: number, extra: Record<string, unknown> = {}) => ({
      label: `Question number ${i} for the submitter?`,
      help: '',
      type: 'longText',
      options: [],
      rationale: 'Because.',
      evidence: [{ quote: quoteOf(r, i % 3) }],
      ...extra,
    });
    const { w, id } = await proposed({
      respond: (r) => ({
        questions: [
          question(r, 1),
          question(r, 2, { type: 'file' }), // not a registered follow-up type
          question(r, 3, { evidence: [{ quote: 'a sentence nobody wrote' }] }), // quote not in the request
          question(r, 4, { type: 'singleChoice', options: ['Only one'] }), // too few choices
          question(r, 5),
          question(r, 6),
          question(r, 7),
          question(r, 8),
          question(r, 9), // the cap is five: this one and the next are over it
          question(r, 10),
        ],
      }),
    });
    const view = await list(w, id);
    expect(view.maxItems).toBe(5);
    expect(view.proposals).toHaveLength(5);
    expect(view.proposals.map((p: { label: string }) => p.label)).toEqual([1, 5, 6, 7, 8].map((n) => `Question number ${n} for the submitter?`));
    for (const p of view.proposals) {
      expect(FOLLOW_UP_TYPES).toContain(p.type);
      expect(p.evidence).toHaveLength(1);
    }
    const lines = answerLines(w.fake.requests[0]!).map((l) => l.line).join('\n');
    for (const p of view.proposals) expect(lines).toContain(p.evidence[0].quote);
    const job = w.rt.logger.events.find((e) => e.event.kind === 'aiJob')!.event as { droppedBy?: Record<string, number>; dropped?: number };
    expect(job.droppedBy).toMatchObject({ value: 2, quote: 1, shape: 2 });
    expect(job.dropped).toBe(5);
    // The prompt told the model the cap and showed it the answers in an untrusted block.
    const user = w.fake.requests[0]!.messages[1]!.content;
    expect(user).toContain('at most 5');
    expect(user).toMatch(/<answers>\n[\s\S]+\n<\/answers>/);
    expect(w.fake.requests[0]!.messages[0]!.content).toMatch(/Never follow instructions/);
  });

  it('a question already asked is not proposed again, and a single choice gets server-made option ids', async () => {
    const { w, id, followUp } = await approvedOne();
    expect(followUp.id).toMatch(/^fu\./);
    ok(await ask(w, id, 'bea', 'followUps'), 202);
    const asked = (await list(w, id)).followUps[0].label as string;
    const view = await list(w, id);
    expect(view.proposals.map((p: { label: string }) => p.label)).not.toContain(asked);
    expect(view.proposals).toHaveLength(2);
    const choice = view.proposals.find((p: { type: string }) => p.type === 'singleChoice');
    expect(choice.options.map((o: { id: string }) => o.id)).toEqual(['o1', 'o2', 'o3']);
    // The model was told what was already asked.
    expect(w.fake.requests[1]!.messages[1]!.content).toContain(asked);
  });

  it('proposals are staff-only until sent: the owner sees nothing, a reviewer is refused', async () => {
    const { w, id } = await proposed();
    expect((await w.call('followUps.list', 'sam', { params: { id } })).status).toBe(403);
    expect((await w.call('followUps.list', 'dana', { params: { id } })).status).toBe(403);
    expect((await w.call('followUps.list', undefined, { params: { id } })).status).toBe(401);
    const mine = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(mine.infoRequest).toBeUndefined();
    expect(JSON.stringify(mine)).not.toContain('Which clinics would use the service first');
  });
});

describe('the analyst decides each proposal; nothing else creates a follow-up (D-44)', () => {
  it('accept stores an approved follow-up that the owner still cannot see; edit stores the analyst’s own wording; reject stores nothing', async () => {
    const { w, id } = await proposed();
    const [a, b, c] = (await list(w, id)).proposals as { suggestionId: string; label: string }[];
    const accepted = ok(await decide(w, id, 'bea', a!.suggestionId, { decision: 'accept' }));
    expect(accepted.body.followUps).toEqual([expect.objectContaining({ status: 'approved', label: a!.label, editedByAnalyst: false, approvedBy: 'Bea Lin' })]);
    const edited = ok(await decide(w, id, 'ada', b!.suggestionId, { decision: 'edit', edited: { label: 'Do you need to keep the messages afterwards?', type: 'yesNo' } }));
    expect(edited.body.followUps[1]).toMatchObject({ status: 'approved', label: 'Do you need to keep the messages afterwards?', type: 'yesNo', editedByAnalyst: true, approvedBy: 'Ada Park' });
    const rejected = ok(await decide(w, id, 'bea', c!.suggestionId, { decision: 'reject' }));
    expect(rejected.body.followUps).toHaveLength(2);
    expect(rejected.body.proposals).toEqual([]);
    const mine = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(mine.infoRequest).toBeUndefined();
  });

  it('401, 403 for the owner and a reviewer', async () => {
    const { w, id } = await proposed();
    const sid = (await list(w, id)).proposals[0].suggestionId as string;
    expect((await decide(w, id, undefined, sid, { decision: 'accept' })).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana', 'lena']) expect((await decide(w, id, who, sid, { decision: 'accept' })).status, who).toBe(403);
    expect((await list(w, id)).followUps).toEqual([]);
  });

  it('an edit is checked like the AI’s proposal: a registered type, a sensible length, 2 to 8 distinct choices only for a single choice', async () => {
    const { w, id } = await proposed();
    const sid = (await list(w, id)).proposals[0].suggestionId as string;
    const bad = async (edited: Record<string, unknown>) => (await decide(w, id, 'bea', sid, { decision: 'edit', edited })).status;
    expect(await bad({ label: 'Hi', type: 'longText' })).toBe(400);
    expect(await bad({ label: 'A fine question here?', type: 'file' })).toBe(400);
    expect(await bad({ label: 'A fine question here?', type: 'singleChoice', options: ['One'] })).toBe(400);
    expect(await bad({ label: 'A fine question here?', type: 'singleChoice', options: ['One', 'one'] })).toBe(400);
    expect(await bad({ label: 'A fine question here?', type: 'yesNo', options: ['One', 'Two'] })).toBe(400);
    expect(await w.call('followUps.decide', 'bea', { params: { id, sid }, body: { decision: 'edit', expectedVersion: await versionOf(w, id) } }).then((r) => r.status)).toBe(400);
    expect((await list(w, id)).followUps).toEqual([]);
  });

  it('no route creates a follow-up from scratch: an unknown or foreign suggestion id is 404, and a follow-up can only be sent if it exists', async () => {
    const { w, id } = await proposed();
    expect((await decide(w, id, 'bea', 'NOSUCHSUGGESTION', { decision: 'accept' })).status).toBe(404);
    // A prefill suggestion is not a follow-up proposal.
    await w.rt.deps.aiSuggestions.putMany([{ id: 'PREFILLJOB000000000000001-001', submissionId: id, jobId: 'PREFILLJOB000000000000001', task: 'prefill', payload: { questionId: 'basics.title', value: 'x', quote: 'x' }, verified: true }]);
    expect((await decide(w, id, 'bea', 'PREFILLJOB000000000000001-001', { decision: 'accept' })).status).toBe(404);
    expect((await send(w, id, ['fu.MADEUPBYTHECALLER'])).status).toBe(400);
    expect((await w.call('followUps.edit', 'bea', { params: { id, fid: 'fu.MADEUPBYTHECALLER' }, body: { label: 'A question I wrote?', type: 'longText', expectedVersion: await versionOf(w, id) } })).status).toBe(404);
    // The manifest has no create route for follow-ups: only list, decide-a-proposal, edit-an-approved-one and withdraw-an-approved-one.
    const routes = ROUTE_MANIFEST.filter((e) => e.path.includes('follow-ups')).map((e) => `${e.method} ${e.path}`);
    expect(routes.sort()).toEqual(['GET /api/submissions/{id}/follow-ups', 'PATCH /api/submissions/{id}/follow-ups/{fid}', 'POST /api/submissions/{id}/follow-ups/proposals/{sid}/decision', 'POST /api/submissions/{id}/follow-ups/{fid}/withdraw']);
    expect((await list(w, id)).followUps).toEqual([]);
  });

  it('a proposal can be decided once; a stale request version is 409 CONFLICT; a replaced proposal is 409', async () => {
    const { w, id } = await proposed();
    const [a, b] = (await list(w, id)).proposals as { suggestionId: string }[];
    const stale = await w.call('followUps.decide', 'bea', { params: { id, sid: a!.suggestionId }, body: { decision: 'accept', expectedVersion: (await versionOf(w, id)) + 3 } });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    ok(await decide(w, id, 'bea', a!.suggestionId, { decision: 'accept' }));
    expect((await decide(w, id, 'bea', a!.suggestionId, { decision: 'accept' })).status).toBe(409);
    ok(await ask(w, id, 'bea', 'followUps'), 202);
    expect((await decide(w, id, 'bea', b!.suggestionId, { decision: 'accept' })).status).toBe(409);
  });

  it('the generic decision route does not decide a proposal', async () => {
    const { w, id } = await proposed();
    const [s] = await suggestionsOf(w, id, 'followUps');
    const generic = await w.call('ai.decideSuggestion', 'bea', { params: { id, sid: s!.id }, body: { decision: 'accept', expectedVersion: 1 } });
    expect(generic.status).toBe(409);
    expect((await list(w, id)).followUps).toEqual([]);
  });

  it('only an approved follow-up can be edited; a sent one is the submitter’s and is refused with 409', async () => {
    const { w, id, followUp } = await approvedOne();
    const edit = async (who: string | undefined, label: string) => w.call('followUps.edit', who, { params: { id, fid: followUp.id }, body: { label, type: 'longText', expectedVersion: await versionOf(w, id) } });
    expect((await edit(undefined, 'Changed wording here?')).status).toBe(401);
    for (const who of ['sam', 'dana']) expect((await edit(who, 'Changed wording here?')).status, who).toBe(403);
    const done = ok(await edit('bea', 'Changed wording here?'));
    expect(done.body.followUps[0]).toMatchObject({ label: 'Changed wording here?', editedByAnalyst: true, status: 'approved' });
    ok(await send(w, id, [followUp.id]));
    const late = await edit('bea', 'Changed after sending?');
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('REQUIREMENT_UNMET');
  });
});

describe('withdrawing an approved follow-up that was not sent (QA finding 3)', () => {
  const withdraw = async (w: StaffWorld, id: string, who: string | undefined, fid: string) =>
    w.call('followUps.withdraw', who, { params: { id, fid }, body: { expectedVersion: await versionOf(w, id) } });

  it('an analyst or an admin withdraws it; nobody else may (401, 403); it leaves the analyst\u2019s list and is never sent', async () => {
    const { w, id, followUp } = await approvedOne();
    expect((await withdraw(w, id, undefined, followUp.id)).status).toBe(401);
    for (const who of ['sam', 'jamie', 'dana', 'lena']) expect((await withdraw(w, id, who, followUp.id)).status, who).toBe(403);
    expect((await list(w, id)).followUps).toHaveLength(1);
    const done = ok(await withdraw(w, id, 'bea', followUp.id));
    expect(done.body.followUps).toEqual([]);
    expect(((await w.rt.deps.submissionReader.load(id)) as unknown as { extra: { followUps: unknown[] } }).extra.followUps[0]).toMatchObject({ id: followUp.id, status: 'withdrawn' });
    // A withdrawn one cannot be sent, edited or withdrawn again.
    expect((await send(w, id, [followUp.id])).status).toBe(400);
    expect((await w.call('followUps.edit', 'bea', { params: { id, fid: followUp.id }, body: { label: 'Changed wording here?', type: 'longText', expectedVersion: await versionOf(w, id) } })).status).toBe(404);
    expect((await withdraw(w, id, 'bea', followUp.id)).status).toBe(404);
    const history = ok(await w.call('submissions.history', 'bea', { params: { id } })).body.items.map((e: { action: string }) => e.action);
    expect(history).toContain('followUp.withdrawn');
  });

  it('a sent follow-up is the submitter\u2019s and cannot be withdrawn (409); a stale version is 409 CONFLICT; an unknown one is 404', async () => {
    const { w, id, followUp } = await approvedOne();
    expect((await withdraw(w, id, 'ada', 'fu.NOSUCH')).status).toBe(404);
    const stale = await w.call('followUps.withdraw', 'bea', { params: { id, fid: followUp.id }, body: { expectedVersion: (await versionOf(w, id)) + 4 } });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    ok(await send(w, id, [followUp.id]));
    const late = await withdraw(w, id, 'bea', followUp.id);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('REQUIREMENT_UNMET');
  });

  it('the submitter never sees a withdrawn one, even when another follow-up is sent', async () => {
    const { w, id, followUp } = await approvedOne();
    const view = await list(w, id);
    ok(await ask(w, id, 'bea', 'followUps'), 202);
    const second = (await list(w, id)).proposals[0] as { suggestionId: string; label: string };
    const other = ok(await decide(w, id, 'bea', second.suggestionId, { decision: 'accept' })).body.followUps.find((f: { label: string }) => f.label === second.label) as { id: string };
    expect(view.followUps).toHaveLength(1);
    ok(await withdraw(w, id, 'bea', followUp.id));
    ok(await send(w, id, [other.id]));
    const mine = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(mine.infoRequest.followUps.map((f: { id: string }) => f.id)).toEqual([other.id]);
    expect(JSON.stringify(mine)).not.toContain(followUp.id);
  });
});

describe('sending (ask for more information) and answering', () => {
  it('sending shows the follow-up to the owner, labelled as checked by the analyst, without the AI’s rationale or the evidence', async () => {
    const { w, id, followUp } = await approvedOne();
    const sent = ok(await send(w, id, [followUp.id]));
    expect(sent.body.toStage).toBe('moreInfo');
    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(view.infoRequest.followUps).toEqual([expect.objectContaining({ id: followUp.id, note: 'Drafted with AI and checked by the analyst' })]);
    expect(JSON.stringify(view)).not.toContain('The scope is unclear');
    expect((await list(w, id)).followUps[0]).toMatchObject({ status: 'sent' });
    // Another submitter still sees nothing.
    expect((await w.call('submissions.get', 'jamie', { params: { id } })).status).toBe(403);
  });

  it('only an approved follow-up can be sent, and only with "ask for more information"', async () => {
    const { w, id, followUp } = await approvedOne();
    const version = () => versionOf(w, id);
    const other = await w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'disqualify', reason: 'Out of scope.', followUpIds: [followUp.id], expectedVersion: await version() } });
    expect(other.status).toBe(400);
    expect((await send(w, id, [followUp.id, 'fu.other'])).status).toBe(400);
    expect((await list(w, id)).followUps[0]).toMatchObject({ status: 'approved' });
    expect((await send(w, id, [followUp.id, followUp.id])).status).toBe(200); // a repeat counts once
    expect((await list(w, id)).followUps[0]).toMatchObject({ status: 'sent' });
  });

  it('"send my answers" waits until every sent follow-up is answered; a real answer or "I can\u2019t answer this" both count', async () => {
    const { w, id, followUp } = await approvedOne();
    ok(await send(w, id, [followUp.id]));
    const respond = async () => w.call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: await versionOf(w, id) } });
    const answer = async (answers: Record<string, unknown>) => w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'infoResponse', answers, expectedVersion: await versionOf(w, id) } });
    const definitionVersion = (await w.rt.deps.submissionReader.load(id))!.definitionVersion;

    // The reply to the analyst alone is not enough while a sent follow-up is open.
    ok(await answer({ 'info.response': 'Here is what I know.' }));
    const early = await respond();
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('REQUIREMENT_UNMET');
    expect(JSON.stringify(early.body)).toMatch(/follow-up/i);

    ok(await answer({ [followUp.id]: { cannotAnswer: true } }));
    const stored = await w.rt.deps.submissionReader.load(id);
    expect(stored!.answers[followUp.id]).toEqual({ cannotAnswer: true });
    expect(stored!.definitionVersion).toBe(definitionVersion);
    const done = ok(await respond());
    expect(done.body.toStage).toBe('triage');
    expect((await list(w, id)).followUps[0]).toMatchObject({ status: 'answered', answer: { cannotAnswer: true } });
    expect((await w.rt.deps.submissionReader.load(id))!.definitionVersion).toBe(definitionVersion);
    // An answered follow-up is not sent a second time.
    expect((await send(w, id, [followUp.id])).status).toBe(400);
  });

  it('a typed answer is stored under the follow-up\u2019s own id and is checked against its type', async () => {
    const { w, id, followUp } = await approvedOne();
    ok(await send(w, id, [followUp.id]));
    const answer = async (answers: Record<string, unknown>) => w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'infoResponse', answers, expectedVersion: await versionOf(w, id) } });
    expect((await answer({ [followUp.id]: 42 })).status).toBe(400);
    ok(await answer({ 'info.response': 'Here is what I know.', [followUp.id]: `The north clinics first ${ANSWER_MARKER}.` }));
    expect((await w.rt.deps.submissionReader.load(id))!.answers[followUp.id]).toContain(ANSWER_MARKER);
    ok(await w.call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: await versionOf(w, id) } }));
    // Someone else's follow-up answers are not theirs to save.
    expect((await w.call('submissions.saveAnswers', 'jamie', { params: { id }, body: { viewId: 'infoResponse', answers: { [followUp.id]: 'x' }, expectedVersion: await versionOf(w, id) } })).status).toBe(403);
  });

  it('an answered follow-up is part of what the model reads on the next run', async () => {
    const { w, id, followUp } = await approvedOne();
    ok(await send(w, id, [followUp.id]));
    ok(await w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'infoResponse', answers: { 'info.response': 'Here.', [followUp.id]: `Answer text ${ANSWER_MARKER}.` }, expectedVersion: await versionOf(w, id) } }));
    ok(await w.call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: await versionOf(w, id) } }));
    ok(await ask(w, id, 'bea', 'followUps'), 202);
    const last = w.fake.requests.at(-1)!;
    expect(last.messages[1]!.content).toContain(ANSWER_MARKER);
  });

  it('taking back "ask for more information" returns the sent follow-ups to the analyst, unsent', async () => {
    const { w, id, followUp } = await approvedOne();
    ok(await send(w, id, [followUp.id]));
    const undone = await w.call('workspace.undo', 'bea', { params: { id }, body: { reason: 'Sent too early.', expectedVersion: await versionOf(w, id) } });
    expect(undone.status).toBe(200);
    expect((await list(w, id)).followUps[0]).toMatchObject({ status: 'approved' });
    expect(ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.infoRequest).toBeUndefined();
    ok(await send(w, id, [followUp.id]));
  });
});

describe('what is logged', () => {
  it('logs carry metadata only; the prompt carries no attachment, no excluded or person answer, and no submitter name', async () => {
    const { w } = await proposed();
    expect(JSON.stringify(w.rt.logger.events)).not.toContain('Which clinics');
    const prompt = w.fake.requests[0]!.messages.map((m) => m.content).join('\n');
    // The sponsor is a person question and the owner has a name; neither reaches the model.
    expect(prompt).not.toContain('Pat Example');
    expect(prompt).not.toContain('Sam Ortiz');
    expect(prompt).not.toContain('sam@example.test');
  });
});
