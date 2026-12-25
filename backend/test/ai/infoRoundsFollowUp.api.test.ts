// A second round with a new follow-up question: the first round's reply and its follow-up answer stay readable, the new round starts unanswered,
// and Undo of the second ask puts the first reply back and hands the new follow-up back to the analyst unsent.
import { describe, expect, it } from 'vitest';
import { ask, inTriage, makeStaffWorld, ok, versionOf } from './staffWorld.ts';

describe('round 2 with a new follow-up question', () => {
  it('the new round starts with the reply and the new follow-up unanswered; the first round is kept on the step; Undo restores it', async () => {
    const w = await makeStaffWorld();
    const id = await inTriage(w);
    const send = async (followUpIds: string[], reason: string) =>
      ok(await w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'requestInfo', reason, followUpIds, expectedVersion: await versionOf(w, id) } }));
    const proposals = async () => {
      ok(await ask(w, id, 'bea', 'followUps'), 202);
      await w.rt.queue.idle();
      return ok(await w.call('followUps.list', 'bea', { params: { id } })).body.proposals as { suggestionId: string }[];
    };
    const accept = async (suggestionId: string) =>
      (
        ok(await w.call('followUps.decide', 'bea', { params: { id, sid: suggestionId }, body: { decision: 'accept', expectedVersion: await versionOf(w, id) } })).body
          .followUps as { id: string; status: string }[]
      ).at(-1)!;

    const first = await accept((await proposals())[0]!.suggestionId);
    await send([first.id], 'Round one.');
    ok(
      await w.call('submissions.saveAnswers', 'sam', {
        params: { id },
        body: { viewId: 'infoResponse', answers: { 'info.response': 'First reply.', [first.id]: 'First follow-up answer.' }, expectedVersion: await versionOf(w, id) },
      }),
    );
    ok(await w.call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: await versionOf(w, id) } }));

    const more = await proposals();
    const second = await accept(more.find((p) => p.suggestionId !== undefined)!.suggestionId);
    expect(second.id).not.toBe(first.id);
    await send([second.id], 'Round two.');
    const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
    expect(view.answers['info.response']).toBeUndefined();
    expect(view.infoRequest.followUps.map((f: { id: string; answer?: unknown }) => [f.id, f.answer])).toEqual([[second.id, undefined]]);
    expect(view.infoRequest.answeredEarlier.map((f: { id: string }) => f.id)).toEqual([first.id]);

    const events = (await w.rt.deps.submissionReader.history(id, { staff: true })).items.filter((e) => e.action === 'requestInfo');
    const before = (events.at(-1)!.detail as { before: { infoReply?: { answers: Record<string, unknown> }; infoRequest?: { message: string } } }).before;
    expect(before.infoRequest?.message).toBe('Round one.');
    expect(before.infoReply?.answers['info.response']).toBe('First reply.');

    ok(await w.call('workspace.undo', 'bea', { params: { id }, body: { reason: 'Too soon.', expectedVersion: await versionOf(w, id) } }));
    const back = (await w.rt.deps.submissionReader.load(id))!;
    expect(back.stage).toBe('triage');
    expect(back.answers['info.response']).toBe('First reply.');
    const fus = ok(await w.call('followUps.list', 'bea', { params: { id } })).body.followUps as { id: string; status: string }[];
    expect(fus.find((f) => f.id === second.id)?.status).toBe('approved');
    expect(fus.find((f) => f.id === first.id)?.status).toBe('answered');
  });
});
