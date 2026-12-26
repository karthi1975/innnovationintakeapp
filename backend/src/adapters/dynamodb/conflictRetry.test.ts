// `TransactionConflict` is an answer only AWS gives, so a small server on this computer gives it, in the words of the real service.
// The real SDK client talks to it: what is tested includes the SDK's own repeats and request tokens.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import { TransactionCancelledError, type TransactOp } from '../table/ItemTable.ts';
import { createDocumentClient } from './client.ts';
import { MAX_TRIES, waitMs } from './conflictRetry.ts';
import { DynamoItemTable } from './DynamoItemTable.ts';

type Answer = 'lost' | { status: number; body: unknown };
const TYPE = 'com.amazonaws.dynamodb.v20120810#';
const cancelled = (...codes: string[]): Answer => ({
  status: 400,
  body: { __type: `${TYPE}TransactionCanceledException`, Message: 'Transaction cancelled', CancellationReasons: codes.map((Code) => ({ Code })) },
});
const itemBusy: Answer = { status: 400, body: { __type: `${TYPE}TransactionConflictException`, message: 'Transaction is ongoing for the item' } };
const done: Answer = { status: 200, body: {} };

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    s.close();
  }
});

/** A table whose database gives these answers in turn, then the last one for ever. */
async function tableThatAnswers(...answers: Answer[]) {
  const calls: { ClientRequestToken?: string }[] = [];
  const waits: number[] = [];
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (c: Buffer) => (text += c.toString()));
    req.on('end', () => {
      calls.push(JSON.parse(text) as { ClientRequestToken?: string });
      const answer = answers[Math.min(calls.length, answers.length) - 1]!;
      if (answer === 'lost') return void req.socket.destroy();
      res.writeHead(answer.status, { 'content-type': 'application/x-amz-json-1.0' });
      res.end(JSON.stringify(answer.body));
    });
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const client = createDocumentClient({ endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  const timing = { sleep: async (ms: number) => void waits.push(ms), random: () => 0 };
  return { table: new DynamoItemTable(client, 'T', timing), calls, waits, tokens: () => calls.map((c) => c.ClientRequestToken) };
}

const OPS: TransactOp[] = [
  { kind: 'put', item: { pk: 'A', sk: 'A' }, condition: { kind: 'notExists' } },
  { kind: 'delete', key: { pk: 'B', sk: 'B' } },
];

describe('a transaction refused because another one holds an item', () => {
  it('is tried again after a wait, as a new call, and goes through', async () => {
    const t = await tableThatAnswers(cancelled('TransactionConflict', 'None'), cancelled('None', 'TransactionConflict'), done);
    await t.table.transact(OPS);
    expect(t.waits).toEqual([25, 50]);
    // An old token would make the database repeat its old answer.
    expect(new Set(t.tokens()).size).toBe(3);
    expect(t.tokens().every((x) => typeof x === 'string' && x !== '')).toBe(true);
  });

  it('is a conflict after the last try, never an unknown error, and the tries are few', async () => {
    const t = await tableThatAnswers(cancelled('TransactionConflict', 'None'));
    await expect(t.table.transact(OPS)).rejects.toBeInstanceOf(ConflictError);
    expect(t.calls).toHaveLength(MAX_TRIES);
    expect(t.waits).toEqual([25, 50, 100, 200]);
  });

  it('a retry that finds a failed condition says so and stops', async () => {
    const t = await tableThatAnswers(cancelled('TransactionConflict', 'None'), cancelled('ConditionalCheckFailed', 'None'), done);
    const error = await t.table.transact(OPS).catch((e: unknown) => e);
    expect((error as TransactionCancelledError).reasons).toEqual(['conditionFailed', 'none']);
    expect(t.calls).toHaveLength(2);
  });

  it('a failed condition beside a busy item, and any other reason, are not tried again', async () => {
    for (const codes of [
      ['ConditionalCheckFailed', 'TransactionConflict'],
      ['ValidationError', 'None'],
    ]) {
      const t = await tableThatAnswers(cancelled(...codes), done);
      await expect(t.table.transact(OPS), codes.join()).rejects.toBeInstanceOf(TransactionCancelledError);
      expect(t.calls, codes.join()).toHaveLength(1);
    }
  });

  it('a lost reply is repeated by the SDK with the SAME token, so a write that went through is not written twice', async () => {
    const t = await tableThatAnswers('lost', done);
    await t.table.transact(OPS);
    expect(t.calls).toHaveLength(2);
    expect(new Set(t.tokens()).size).toBe(1);
    expect(t.waits).toEqual([]);
  });
});

describe('a single write refused because a transaction holds the item', () => {
  it('is tried again and counts once', async () => {
    const t = await tableThatAnswers(itemBusy, itemBusy, { status: 200, body: { Attributes: { seq: { N: '7' } } } });
    expect(await t.table.increment({ pk: 'C', sk: 'C' }, 'seq', 1)).toBe(7);
    expect(t.calls).toHaveLength(3);
    expect(t.waits).toEqual([25, 50]);
  });

  it('is a conflict after the last try', async () => {
    const t = await tableThatAnswers(itemBusy);
    await expect(t.table.increment({ pk: 'C', sk: 'C' }, 'seq', 1)).rejects.toBeInstanceOf(ConflictError);
    expect(t.calls).toHaveLength(MAX_TRIES);
  });
});

it('the waits are shortened at random, by half at most', () => {
  expect([0, 1, 2, 3].map((n) => waitMs(n, 0))).toEqual([25, 50, 100, 200]);
  expect([0, 1, 2, 3].map((n) => waitMs(n, 0.9999))).toEqual([13, 25, 50, 100]);
});
