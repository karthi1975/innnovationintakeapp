// The reply says which question it was written for (`answersAskAt`). An answer written for a question that was taken back or replaced is
// refused with QUESTION_CHANGED and nothing is written. One suite, run on the in-memory table and on DynamoDB Local.
import { expect, it } from 'vitest';
import { baAnswers, ok, submitRequest, transition, versionOf, type World } from '../workspace/world.ts';

const REPLY = 'Yes, go on.';
const SAVE_WORDS = 'The question changed while you were writing. Nothing was saved.';
const SEND_WORDS = 'The question changed while you were writing. Nothing was sent.';

export function answersAskTests(getWorld: () => World): void {
  const stored = async (w: World, id: string) => (await w.rt.deps.submissionReader.load(id))!;
  const events = async (w: World, id: string) => (await w.rt.deps.submissionReader.history(id, { staff: true })).items.length;
  const askedAt = async (w: World, id: string): Promise<string> => ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view.infoRequest.at;
  const ask = async (w: World, id: string, reason: string): Promise<string> => {
    ok(await transition(w, id, 'bea', 'requestInfo', { reason }));
    return askedAt(w, id);
  };
  const takeBack = async (w: World, id: string) =>
    ok(await w.call('workspace.undo', 'bea', { params: { id }, body: { reason: 'Wrong question.', expectedVersion: await versionOf(w, id) } }));
  const save = async (w: World, id: string, over: object = {}, who = 'sam') =>
    w.call('submissions.saveAnswers', who, {
      params: { id },
      body: { viewId: 'infoResponse', answers: { 'info.response': REPLY }, expectedVersion: await versionOf(w, id), ...over },
    });
  const send = async (w: World, id: string, over: object = {}, who = 'sam') =>
    w.call('submissions.transition', who, { params: { id }, body: { transitionId: 'respondInfo', expectedVersion: await versionOf(w, id), ...over } });
  /** Refused with the new code, and the request and its history are as they were. */
  const refused = async (w: World, id: string, words: string, run: () => ReturnType<typeof save>) => {
    const before = [await stored(w, id), await events(w, id)];
    const r = await run();
    expect([r.status, r.body.error], JSON.stringify(r.body)).toEqual([409, { code: 'QUESTION_CHANGED', message: words }]);
    expect([await stored(w, id), await events(w, id)]).toEqual(before);
  };
  const asked = async () => {
    const w = getWorld();
    const { id } = await submitRequest(w);
    return { w, id, a: await ask(w, id, 'Question A?') };
  };

  it('A taken back and B asked: the words for A are not saved and not sent, whatever version comes with them', async () => {
    const { w, id, a } = await asked();
    const old = await versionOf(w, id);
    await takeBack(w, id);
    await refused(w, id, SAVE_WORDS, () => save(w, id, { answersAskAt: a }));
    await refused(w, id, SEND_WORDS, () => send(w, id, { answersAskAt: a }));
    const b = await ask(w, id, 'Question B?');
    expect(b).not.toBe(a);
    for (const expectedVersion of [await versionOf(w, id), old]) {
      await refused(w, id, SAVE_WORDS, () => save(w, id, { answersAskAt: a, expectedVersion }));
      await refused(w, id, SEND_WORDS, () => send(w, id, { answersAskAt: a, expectedVersion }));
    }
    // Any form of the reply page counts, not only the reply itself.
    await refused(w, id, SAVE_WORDS, () => save(w, id, { answersAskAt: a, viewId: 'round1', answers: { 'basics.title': 'New title' } }));
    // The reply to B, with its own `at`, goes through.
    ok(await save(w, id, { answersAskAt: b }));
    expect(ok(await send(w, id, { answersAskAt: b })).body.toStage).toBe('triage');
  });

  it('A answered from a second tab, then B asked: the first tab changes nothing', async () => {
    const { w, id, a } = await asked();
    ok(await save(w, id, { answersAskAt: a }));
    ok(await send(w, id, { answersAskAt: a }));
    await refused(w, id, SEND_WORDS, () => send(w, id, { answersAskAt: a }));
    await ask(w, id, 'Question B?');
    await refused(w, id, SAVE_WORDS, () => save(w, id, { answersAskAt: a, answers: { 'info.response': 'Late words.' } }));
    await refused(w, id, SEND_WORDS, () => send(w, id, { answersAskAt: a }));
  });

  it('the right question with an old version is still a plain conflict', async () => {
    const { w, id, a } = await asked();
    const old = await versionOf(w, id);
    ok(await save(w, id, { answersAskAt: a }));
    for (const r of [
      await save(w, id, { answersAskAt: a, expectedVersion: old, answers: { 'info.response': 'Other.' } }),
      await send(w, id, { answersAskAt: a, expectedVersion: old }),
    ])
      expect([r.status, r.body.error.code, r.body.error.currentVersion]).toEqual([409, 'CONFLICT', old + 1]);
  });

  it('not given: as before', async () => {
    const { w, id } = await asked();
    await takeBack(w, id);
    expect((await save(w, id)).body.error.code).toBe('WRONG_STAGE');
    await ask(w, id, 'Question B?');
    ok(await save(w, id));
    ok(await send(w, id));
  });

  it('another person is refused as before and learns nothing of the question', async () => {
    const { w, id, a } = await asked();
    await takeBack(w, id);
    for (const answersAskAt of [a, '2020-01-01T00:00:00.000Z'])
      for (const r of [await save(w, id, { answersAskAt }, 'jamie'), await send(w, id, { answersAskAt }, 'jamie')])
        expect([r.status, r.body.error.code]).toEqual([403, 'FORBIDDEN']);
  });

  it('only the reply step takes it, and an empty one is not valid', async () => {
    const { w, id, a } = await asked();
    await takeBack(w, id);
    const r = await w.call('submissions.transition', 'bea', {
      params: { id },
      body: { transitionId: 'requestInfo', reason: 'B?', answersAskAt: a, expectedVersion: await versionOf(w, id) },
    });
    expect([r.status, r.body.error.code, Object.keys(r.body.error.fieldErrors)]).toEqual([400, 'VALIDATION', ['answersAskAt']]);
    expect((await save(w, id, { answersAskAt: '' })).status).toBe(400);
  });

  it('the question changes between the check and the write: nothing is written, and the code is the same', async () => {
    const { w, id, a } = await asked();
    ok(await save(w, id, { answersAskAt: a }));
    const writer = w.rt.deps.submissionWriter;
    for (const [words, run] of [
      [SAVE_WORDS, (at: string) => save(w, id, { answersAskAt: at, answers: { 'info.response': 'Late words.' } })],
      [SEND_WORDS, (at: string) => send(w, id, { answersAskAt: at })],
    ] as const) {
      const at = await askedAt(w, id);
      let between: { version: number; events: number } | undefined;
      w.rt.deps.submissionWriter = Object.assign(Object.create(writer) as typeof writer, {
        commit: async (...args: Parameters<typeof writer.commit>) => {
          w.rt.deps.submissionWriter = writer;
          // A second tab sends the reply, and the coordinator asks the next question.
          ok(await send(w, id));
          await ask(w, id, 'Question B?');
          ok(await save(w, id, { answers: { 'info.response': 'The reply to B.' } }));
          between = { version: await versionOf(w, id), events: await events(w, id) };
          return writer.commit(...args);
        },
      });
      const r = await run(at);
      w.rt.deps.submissionWriter = writer;
      expect([r.status, r.body.error]).toEqual([409, { code: 'QUESTION_CHANGED', message: words }]);
      expect({ version: await versionOf(w, id), events: await events(w, id) }).toEqual(between);
      expect(await stored(w, id)).toMatchObject({ stage: 'moreInfo', answers: { 'info.response': 'The reply to B.' } });
    }
  });

  it('a reply saved and the question taken back at the same moment: one of them wins, never both', async () => {
    for (let i = 0; i < 5; i += 1) {
      const { w, id, a } = await asked();
      const expectedVersion = await versionOf(w, id);
      const [saved, undone] = await Promise.all([
        save(w, id, { answersAskAt: a, expectedVersion }),
        w.call('workspace.undo', 'bea', { params: { id }, body: { reason: 'Wrong question.', expectedVersion } }),
      ]);
      expect([saved.status, undone.status].sort()).toEqual([200, 409]);
      if (saved.status === 409) expect(saved.body.error.code).toBe('QUESTION_CHANGED');
      expect((await stored(w, id)).stage).toBe(saved.status === 200 ? 'moreInfo' : 'triage');
    }
  });

  it('two questions never share an `at`, also when the clock stands still, and it is the same after a second one is taken back', async () => {
    const { w, id, a } = await asked();
    const now = w.rt.deps.clock.now;
    w.rt.deps.clock.now = () => a;
    try {
      ok(await save(w, id, { answersAskAt: a }));
      ok(await send(w, id, { answersAskAt: a }));
      const b = await ask(w, id, 'Question B?');
      w.rt.deps.clock.now = now;
      expect(b).not.toBe(a);
      await takeBack(w, id);
      expect(await askedAt(w, id)).toBe(a);
      w.rt.deps.clock.now = () => a;
      const c = await ask(w, id, 'Question C?');
      expect(new Set([a, b, c]).size).toBe(3);
    } finally {
      w.rt.deps.clock.now = now;
    }
  });

  it('it stays the same through saves and through a move to assessment', async () => {
    const { w, id, a } = await asked();
    ok(await save(w, id, { answersAskAt: a }));
    expect(await askedAt(w, id)).toBe(a);
    ok(await send(w, id, { answersAskAt: a }));
    await baAnswers(w, id, 'round2');
    ok(await transition(w, id, 'bea', 'startAssessment'));
    expect(await askedAt(w, id)).toBe(a);
  });
}
