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
