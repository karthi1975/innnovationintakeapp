// Two people acting at once, through the real routes. AWS then refuses a write with `TransactionConflict`; DynamoDB Local never does, so
// here the refusal is put in front of it: the real client, the real table, and an answer that wrote nothing.
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDocumentClient } from '../../src/adapters/dynamodb/client.ts';
import { DynamoItemTable } from '../../src/adapters/dynamodb/DynamoItemTable.ts';
import { apiFor, ROUND1_COMPLETE, type ApiResult } from '../helpers/api.ts';
import { buildTestDeps, TEST_SPONSOR } from '../helpers/deps.ts';
import { idOf, ok, PEOPLE_WS, submitRequest, versionOf, type World } from '../workspace/world.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from './dynamoEnv.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('a write that meets another one on AWS (DynamoDB Local)', () => {
  guardToDynamoLocal();
  let w: World;
  let dispose: () => Promise<void>;
  let refusals = 0;
  let refused = 0;

  beforeAll(async () => {
    const fresh = await freshDynamoTable();
    dispose = fresh.dispose;
    const client = createDocumentClient({ endpoint: DYNAMO_ENDPOINT! });
    client.middlewareStack.add(
      (next) => async (args) => {
        const items = (args.input as { TransactItems?: unknown[] }).TransactItems;
        if (items && refusals > 0) {
          refusals -= 1;
          refused += 1;
          throw new TransactionCanceledException({
            message: 'Transaction cancelled',
            $metadata: {},
            CancellationReasons: Array.from({ length: items.length }, (_, i) => ({ Code: i === 0 ? 'TransactionConflict' : 'None' })),
          });
        }
        return next(args);
      },
      { step: 'initialize', name: 'refuseAsBusy' },
    );
    const table = new DynamoItemTable(client, fresh.name, { sleep: async () => undefined, random: () => 0 });
    const rt = await buildTestDeps({ people: PEOPLE_WS, table });
    w = { rt, call: apiFor(rt.deps) } as World;
  });
  afterAll(async () => dispose?.());

  /** Runs `act` while the next `times` writes are refused as busy. */
  const busy = async <T>(times: number, act: () => Promise<T>): Promise<T> => {
    refusals = times;
    refused = 0;
    try {
      return await act();
    } finally {
      refusals = 0;
      expect(refused).toBeGreaterThan(0);
    }
  };
  const ALWAYS = Number.POSITIVE_INFINITY;
  const history = async (id: string) => (await w.rt.deps.submissionReader.history(id, { staff: true })).items.map((e) => e.action);

  it('a save and a Send go through on a later try, once each', async () => {
    const id = idOf(ok(await w.call('submissions.create', 'sam', { body: { typeId: 'innovation' } }), 201));
    const saved = ok(await busy(2, () => w.call('submissions.saveAnswers', 'sam', { params: { id }, body: { viewId: 'round1', answers: ROUND1_COMPLETE, expectedVersion: 1 } })));
    expect(saved.body.version).toBe(2);
    const sent = ok(await busy(3, () => w.call('submissions.transition', 'sam', { params: { id }, body: { transitionId: 'submit', expectedVersion: 2 } })));
    expect(sent.body.submission.version).toBe(3);
    expect(await history(id)).toEqual(['created', 'answersSaved', 'submit']);
  });

  it('two requests sent at the same moment both go through, with two numbers', async () => {
    const drafts = await Promise.all(
      ['sam', 'jamie'].map(async (who) => {
        const id = idOf(ok(await w.call('submissions.create', who, { body: { typeId: 'innovation' } }), 201));
        ok(await w.call('submissions.saveAnswers', who, { params: { id }, body: { viewId: 'round1', answers: ROUND1_COMPLETE, expectedVersion: 1 } }));
        return { who, id };
      }),
    );
    refusals = 3;
    const sent = await Promise.all(drafts.map((d) => w.call('submissions.transition', d.who, { params: { id: d.id }, body: { transitionId: 'submit', expectedVersion: 2 } })));
    expect(refusals).toBe(0);
    expect(sent.map((r) => r.status)).toEqual([200, 200]);
    expect(new Set(sent.map((r) => r.body.reference)).size).toBe(2);
  });

  it('an item that stays busy is a 409 the pages know, and nothing is written', async () => {
    const { id, version } = await submitRequest(w);
    const before = await history(id);
    const draft = ok(await w.call('admin.draft.open', 'ada', { params: { typeId: 'innovation' } }), 201).body.draft as { revision: number };
    const edit = {
      op: 'update',
      collection: 'section',
      id: (await w.rt.deps.definitions.getPublished('innovation'))!.sections[0]!.id,
      set: { title: 'Another title' },
    };
    const sponsor = { name: 'Pat Changed', email: TEST_SPONSOR.email, department: TEST_SPONSOR.department, title: TEST_SPONSOR.title, active: true };
    const writes: [string, () => Promise<ApiResult>][] = [
      ['a step', () => w.call('submissions.transition', 'bea', { params: { id }, body: { transitionId: 'requestInfo', expectedVersion: version, reason: 'Which unit?' } })],
      [
        'a save',
        () => w.call('submissions.saveAnswers', 'bea', { params: { id }, body: { viewId: 'round2', answers: { 'fact.existingServiceScope': false }, expectedVersion: version } }),
      ],
      ['a draft edit', () => w.call('admin.draft.edit', 'ada', { params: { typeId: 'innovation' }, body: { edit, baseRevision: draft.revision } })],
      ['a sponsor', () => w.call('admin.sponsors.update', 'ada', { params: { sponsorId: TEST_SPONSOR.id }, body: { ...sponsor, expectedVersion: 1 } })],
      ['a new sponsor', () => w.call('admin.sponsors.create', 'ada', { body: { ...sponsor, email: 'new.person@example.org' } })],
      ['the contact', () => w.call('admin.settings.intakeContact', 'ada', { body: { contact: { name: 'Pat Example', email: 'pat@example.org' }, expectedVersion: 0 } })],
    ];
    for (const [what, act] of writes) {
      const r = await busy(ALWAYS, act);
      expect([what, r.status, r.body.error?.code ?? r.body.code]).toEqual([what, 409, 'CONFLICT']);
    }
    expect(await versionOf(w, id)).toBe(version);
    expect(await history(id)).toEqual(before);
    expect((await w.rt.deps.sponsors.get(TEST_SPONSOR.id))!.version).toBe(1);
    // The same save, sent again when the item is free, is taken.
    ok(await writes[1]![1]());
  });
  it('the lock of an AI job: a second person meets a held lock, and a finished job does not fail because its lock is busy', async () => {
    const jobs = w.rt.deps.aiJobs!;
    const now = 1_800_000_000;
    expect(await busy(1, () => jobs.acquireLock('S1', 'followUps', undefined, 60, now, 'first'))).toBe(true);
    expect(await busy(1, () => jobs.acquireLock('S1', 'followUps', undefined, 60, now, 'second'))).toBe(false);
    await busy(ALWAYS, () => jobs.releaseLock('S1', 'followUps', undefined, 'first'));
    expect(await jobs.lockOwner('S1', 'followUps', undefined, now)).toBe('first');
    await busy(2, () => jobs.releaseLock('S1', 'followUps', undefined, 'first'));
    expect(await jobs.lockOwner('S1', 'followUps', undefined, now)).toBeNull();
  });
});
