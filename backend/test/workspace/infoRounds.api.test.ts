// Rounds of "ask for more information": each round has its own reply, the reply of an earlier round is kept on the step's event (not lost),
// Undo of a second ask puts the first reply back exactly, and only staff read the earlier round.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { PEOPLE_WS, SpyTable, ok, submitRequest, transition, versionOf, type World } from './world.ts';

let w: World;
let dispose: (() => Promise<void>) | undefined;
/** The same tests run on the in-memory table and, when DYNAMODB_LOCAL_ENDPOINT is set, on DynamoDB Local with a table of their own. */
async function worldOn(make: () => Promise<{ table: ItemTable; dispose?: () => Promise<void> }>): Promise<void> {
  const made = await make();
  dispose = made.dispose;
  const spy = new SpyTable(made.table);
  const rt = await buildTestDeps({ people: PEOPLE_WS, table: spy });
  w = { rt, spy, call: apiFor(rt.deps), def: (await rt.deps.definitions.getPublished('innovation'))! };
}
afterEach(async () => {
  await dispose?.();
  dispose = undefined;
});

const events = async (id: string) => (await w.rt.deps.submissionReader.history(id, { staff: true })).items;
const reply = async (id: string, text: string) =>
  ok(
    await w.call('submissions.saveAnswers', 'sam', {
      params: { id },
      body: { viewId: 'infoResponse', answers: { 'info.response': text }, expectedVersion: await versionOf(w, id) },
    }),
  );
const ask = (id: string, reason: string, askedQuestionIds: string[]) => transition(w, id, 'bea', 'requestInfo', { reason, askedQuestionIds });
const undo = async (id: string) => ok(await w.call('workspace.undo', 'bea', { params: { id }, body: { reason: 'Asked too soon.', expectedVersion: await versionOf(w, id) } }));
const asked = (list: Awaited<ReturnType<typeof events>>) => list.filter((e) => e.action === 'requestInfo');
type Before = { infoRequest?: { message: string; askedQuestionIds: string[] }; infoReply?: { answers: Record<string, unknown>; meta?: Record<string, unknown> } };
const beforeOf = (e: { detail?: unknown }): Before => ((e.detail as { before?: Before } | undefined)?.before ?? {}) as Before;

/** Round 1 asked about the beneficiaries and answered; the request is back in triage. */
async function roundOne(): Promise<string> {
  const { id } = await submitRequest(w, 'sam');
  ok(await ask(id, 'Which units?', ['basics.beneficiaries']));
  await reply(id, 'Med-surg first.');
  ok(await transition(w, id, 'sam', 'respondInfo'));
  return id;
}

const suites: [string, () => Promise<{ table: ItemTable; dispose?: () => Promise<void> }>, boolean][] = [
  ['in memory', async () => ({ table: new MemoryItemTable() }), false],
  ['DynamoDB Local', freshDynamoTable, true],
];
for (const [where, make, needsDynamo] of suites)
  describe.skipIf(needsDynamo && !DYNAMO_ENDPOINT)(`a second round of "ask for more information": ${where}`, () => {
    if (needsDynamo) guardToDynamoLocal();
    beforeEach(() => worldOn(make));

    it("starts with its own reply unanswered; the first question and reply are kept on the step, with the reply's meta, for staff only", async () => {
      const id = await roundOne();
      const first = (await w.rt.deps.submissionReader.load(id))!;
      ok(await ask(id, 'And the title?', ['basics.title']));
      const now = (await w.rt.deps.submissionReader.load(id))!;
      expect(now.answers['info.response']).toBeUndefined();
      expect(now.answers['basics.beneficiaries']).toEqual(first.answers['basics.beneficiaries']);
      const second = asked(await events(id)).at(-1)!;
      const before = beforeOf(second);
      expect(before.infoRequest).toMatchObject({ message: 'Which units?', askedQuestionIds: ['basics.beneficiaries'] });
      expect(before.infoReply?.answers).toEqual({ 'info.response': first.answers['info.response'] });
      expect(before.infoReply?.meta).toEqual(
        first.extra['answerMeta'] === undefined ? undefined : { 'info.response': (first.extra['answerMeta'] as Record<string, unknown>)['info.response'] },
      );
      // Staff read it through the history route.
      const staffRead = ok(await w.call('submissions.history', 'bea', { params: { id }, query: {} })).body;
      expect(JSON.stringify(staffRead.items.filter((e: { action: string }) => e.action === 'requestInfo').at(-1))).toContain('Med-surg first.');
      // The requester reads none of it: their history has no detail at all.
      const mine = ok(await w.call('submissions.history', 'sam', { params: { id }, query: {} })).body;
      expect(JSON.stringify(mine)).not.toMatch(/infoReply|Med-surg first|detail/);
      expect(JSON.stringify(ok(await w.call('submissions.get', 'sam', { params: { id } })).body)).not.toContain('infoReply');
    });

    it('a half-done reply of round 2 is kept; sending it, the first reply is still readable on the step', async () => {
      const id = await roundOne();
      ok(await ask(id, 'And the title?', ['basics.title']));
      await reply(id, 'Half of the second answer');
      const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
      expect(view.stage.id).toBe('moreInfo');
      expect(view.answers['info.response'].value).toBe('Half of the second answer');
      await reply(id, 'The second answer.');
      ok(await transition(w, id, 'sam', 'respondInfo'));
      expect(beforeOf(asked(await events(id)).at(-1)!).infoReply?.answers['info.response']).toBe('Med-surg first.');
      expect((await w.rt.deps.submissionReader.load(id))!.answers['info.response']).toBe('The second answer.');
    });

    it('with only a message and the same question again, the reply is also its own', async () => {
      const id = await roundOne();
      ok(await ask(id, 'Again please.', ['basics.beneficiaries']));
      expect((await w.rt.deps.submissionReader.load(id))!.answers['info.response']).toBeUndefined();
      await reply(id, 'Again: med-surg.');
      ok(await transition(w, id, 'sam', 'respondInfo'));
      ok(await ask(id, 'Only a message.', []));
      expect((await w.rt.deps.submissionReader.load(id))!.answers['info.response']).toBeUndefined();
      expect(beforeOf(asked(await events(id)).at(-1)!).infoReply?.answers['info.response']).toBe('Again: med-surg.');
    });

    it('Undo of the second ask puts back the first question and the first reply exactly, and nobody is asked to answer', async () => {
      const id = await roundOne();
      const first = (await w.rt.deps.submissionReader.load(id))!;
      ok(await ask(id, 'And the title?', ['basics.title']));
      const r = await undo(id);
      expect(r.body).toMatchObject({ undoneTransitionId: 'requestInfo', toStage: 'triage' });
      const back = (await w.rt.deps.submissionReader.load(id))!;
      expect(back.stage).toBe('triage');
      expect(back.answers['info.response']).toEqual(first.answers['info.response']);
      expect(back.extra['answerMeta']).toEqual(first.extra['answerMeta']);
      expect(back.extra['infoRequest']).toEqual(first.extra['infoRequest']);
      const view = ok(await w.call('submissions.get', 'sam', { params: { id } })).body;
      expect(view.view.stage.id).toBe('triage');
      expect(view.editableViewIds).not.toContain('infoResponse');
    });

    it('Undo of a first ask (no earlier reply) leaves no reply behind', async () => {
      const { id } = await submitRequest(w, 'sam');
      ok(await ask(id, 'Which units?', ['basics.beneficiaries']));
      await undo(id);
      expect((await w.rt.deps.submissionReader.load(id))!.answers['info.response']).toBeUndefined();
    });

    describe('what the requester reads of the earlier rounds (D-101)', () => {
      const earlierOf = async (id: string, who = 'sam') =>
        ok(await w.call('submissions.get', who, { params: { id } })).body.view.earlierInfo as { question: string; askedBy?: string; reply?: string }[] | undefined;
      const round = async (id: string, question: string, answer: string, askedQuestionIds = ['basics.beneficiaries']) => {
        ok(await ask(id, question, askedQuestionIds));
        await reply(id, answer);
        ok(await transition(w, id, 'sam', 'respondInfo'));
      };

      it('one round, answered or not: nothing earlier. A second ask lists the first question and their reply; their own history still has no detail', async () => {
        const { id } = await submitRequest(w, 'sam');
        ok(await ask(id, 'Which units?', ['basics.beneficiaries']));
        expect(await earlierOf(id)).toBeUndefined();
        await reply(id, 'Med-surg first.');
        ok(await transition(w, id, 'sam', 'respondInfo'));
        expect(await earlierOf(id)).toBeUndefined();
        ok(await ask(id, 'And the title?', ['basics.title']));
        expect(await earlierOf(id)).toEqual([expect.objectContaining({ question: 'Which units?', askedBy: 'Bea Lin', reply: 'Med-surg first.' })]);
        // and afterwards, once the second question is answered too
        await reply(id, 'The title is right.');
        ok(await transition(w, id, 'sam', 'respondInfo'));
        expect((await earlierOf(id))?.map((r) => [r.question, r.reply])).toEqual([['Which units?', 'Med-surg first.']]);
      });

      it.each([
        ['untouched', undefined],
        ['corrected privately', { pendingPublish: true }],
        ['corrected and shared', { pendingPublish: false }],
      ])('a reply %s: the requester reads of it afterwards exactly what they read the moment before the second ask', async (_n, mark) => {
        const { id } = await submitRequest(w, 'sam');
        ok(await ask(id, 'Which units?', ['basics.beneficiaries']));
        await reply(id, 'Med-surg first.');
        ok(await transition(w, id, 'sam', 'respondInfo'));
        if (mark) {
          const agg = (await w.rt.deps.submissionReader.load(id))!;
          const extra = { ...agg.extra, answerMeta: { ...(agg.extra['answerMeta'] as object), 'info.response': mark } };
          await w.rt.deps.submissionWriter.commit({ ...agg, extra }, agg.version, []);
        }
        const read = async () => ok(await w.call('submissions.get', 'sam', { params: { id } })).body.view;
        const before = (await read()).answers['info.response']?.value;
        expect(before).toBe('Med-surg first.');
        ok(await ask(id, 'And the title?', ['basics.title']));
        expect((await earlierOf(id))?.[0]?.reply).toBe(before);
        expect(JSON.stringify(await read())).not.toContain('pendingPublish');
        // Undo puts the reply, its mark and its reading back exactly.
        await undo(id);
        expect((await read()).answers['info.response']?.value).toBe(before);
        expect(((await w.rt.deps.submissionReader.load(id))!.extra['answerMeta'] as Record<string, unknown>)?.['info.response']).toEqual(mark);
      });

      it('three rounds list the first two, oldest first, and never the open one', async () => {
        const { id } = await submitRequest(w, 'sam');
        await round(id, 'Round one?', 'One.');
        await round(id, 'Round two?', 'Two.');
        ok(await ask(id, 'Round three?', ['basics.title']));
        expect((await earlierOf(id))?.map((r) => [r.question, r.reply])).toEqual([
          ['Round one?', 'One.'],
          ['Round two?', 'Two.'],
        ]);
      });

      it('Undo of the last ask: that round is open again and is not listed as earlier', async () => {
        const { id } = await submitRequest(w, 'sam');
        await round(id, 'Round one?', 'One.');
        ok(await ask(id, 'Round two?', ['basics.title']));
        expect(await earlierOf(id)).toHaveLength(1);
        await undo(id);
        expect(await earlierOf(id)).toBeUndefined();
      });

      it('a reopen changes nothing of it', async () => {
        const { id } = await submitRequest(w, 'sam');
        await round(id, 'Round one?', 'One.');
        ok(await ask(id, 'Round two?', ['basics.title']));
        await reply(id, 'Two.');
        ok(await transition(w, id, 'sam', 'respondInfo'));
        ok(await transition(w, id, 'bea', 'disqualify', { reason: 'Duplicate.' }));
        ok(await transition(w, id, 'ada', 'reopen', { reason: 'New facts.' }));
        expect((await earlierOf(id))?.map((r) => r.question)).toEqual(['Round one?']);
      });

      it('another requester is refused the request and so reads nothing of it; staff views carry no such field', async () => {
        const { id } = await submitRequest(w, 'sam');
        await round(id, 'Round one?', 'One.');
        ok(await ask(id, 'Round two?', ['basics.title']));
        const other = await w.call('submissions.get', 'jamie', { params: { id } });
        expect(other.status).toBe(403);
        expect(JSON.stringify(other.body)).not.toMatch(/Round one|earlierInfo/);
        for (const who of ['bea', 'dana']) {
          const r = await w.call('submissions.get', who, { params: { id } });
          expect(JSON.stringify(r.body), who).not.toContain('earlierInfo');
        }
      });
    });

    it('an old event with no `infoReply` still works to undo', async () => {
      const id = await roundOne();
      ok(await ask(id, 'And the title?', ['basics.title']));
      // Make the event look like data written before the field existed.
      const last = asked(await events(id)).at(-1)!;
      const detail = last.detail as { before?: Record<string, unknown> };
      delete detail.before?.['infoReply'];
      await undo(id);
      expect((await w.rt.deps.submissionReader.load(id))!.stage).toBe('triage');
    });
  });
