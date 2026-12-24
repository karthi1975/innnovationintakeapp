// The one production implementation of `ItemTable` (ARCH "Table seam"). It runs against AWS when
// deployed and against the DynamoDB Local container on a local run. It has no scan and no filter.
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import type {
  CancelReason,
  Condition,
  CountArgs,
  ItemKey,
  ItemTable,
  QueryArgs,
  QueryResult,
  TableItem,
  TransactOp,
} from '../table/ItemTable.ts';
import { InvalidCursorError, TransactionCancelledError } from '../table/ItemTable.ts';
import { gsiByName } from '../table/schema.ts';

const MAX_TRANSACT_OPS = 100;

type Attrs = { names: Record<string, string>; values: Record<string, unknown> };

/** Builds `ConditionExpression` text, registering placeholders in `attrs`. */
function conditionExpression(c: Condition, attrs: Attrs, prefix: string): string {
  switch (c.kind) {
    case 'notExists':
      return 'attribute_not_exists(pk)';
    case 'versionEquals':
    case 'attrEquals': {
      const attribute = c.kind === 'versionEquals' ? (c.attribute ?? 'version') : c.attribute;
      attrs.names[`#${prefix}a`] = attribute;
      attrs.values[`:${prefix}v`] = c.value;
      return `#${prefix}a = :${prefix}v`;
    }
    case 'counterEquals':
      attrs.names[`#${prefix}a`] = c.attribute;
      attrs.values[`:${prefix}v`] = c.value;
      return c.value === 0 ? `attribute_not_exists(pk) OR attribute_not_exists(#${prefix}a) OR #${prefix}a = :${prefix}v` : `#${prefix}a = :${prefix}v`;
    case 'notExistsOrExpired':
      attrs.names[`#${prefix}t`] = 'ttl';
      attrs.values[`:${prefix}n`] = c.nowEpochSeconds;
      return `attribute_not_exists(pk) OR #${prefix}t <= :${prefix}n`;
  }
}

function withCondition(condition: Condition | undefined, prefix: string, attrs: Attrs): string | undefined {
  return condition ? conditionExpression(condition, attrs, prefix) : undefined;
}

const nonEmpty = <T extends object>(o: T): T | undefined => (Object.keys(o).length > 0 ? o : undefined);

function reasonOf(code: string | undefined): CancelReason {
  switch (code) {
    case undefined:
    case 'None':
      return 'none';
    case 'ConditionalCheckFailed':
      return 'conditionFailed';
    case 'TransactionConflict':
      return 'conflict';
    default:
      return 'other';
  }
}

function encodeCursor(key: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(key)).toString('base64url');
}
/** The key a cursor stands for: exactly the key attributes of this query, each a string. Anything else is not a cursor this table gave. */
function decodeCursor(cursor: string, keyAttributes: readonly string[]): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      const key = value as Record<string, unknown>;
      const names = Object.keys(key);
      if (names.length === keyAttributes.length && keyAttributes.every((k) => typeof key[k] === 'string')) return key;
    }
  } catch {
    /* fall through */
  }
  throw new InvalidCursorError();
}

export class DynamoItemTable implements ItemTable {
  constructor(
    private readonly client: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async get(key: ItemKey, opts?: { consistent?: boolean }): Promise<TableItem | null> {
    const out = await this.client.send(
      new GetCommand({ TableName: this.tableName, Key: { pk: key.pk, sk: key.sk }, ConsistentRead: opts?.consistent === true }),
    );
    return (out.Item as TableItem | undefined) ?? null;
  }

  private keyCondition(args: CountArgs): {
    IndexName?: string;
    KeyConditionExpression: string;
    ExpressionAttributeNames: Record<string, string>;
    ExpressionAttributeValues: Record<string, unknown>;
    ScanIndexForward: boolean;
    ConsistentRead?: boolean;
    keyAttributes: string[];
  } {
    const gsi = args.index ? gsiByName(args.index) : undefined;
    if (gsi && args.consistent) throw new Error('consistent reads are not supported on a global secondary index');
    const pkName = gsi ? gsi.pk : 'pk';
    const skName = gsi ? gsi.sk : 'sk';
    const names: Record<string, string> = { '#pk': pkName };
    const values: Record<string, unknown> = { ':pk': args.pk };
    let expression = '#pk = :pk';
    if (args.sk) {
      names['#sk'] = skName;
      if ('beginsWith' in args.sk) {
        values[':sk'] = args.sk.beginsWith;
        expression += ' AND begins_with(#sk, :sk)';
      } else {
        values[':lo'] = args.sk.between[0];
        values[':hi'] = args.sk.between[1];
        expression += ' AND #sk BETWEEN :lo AND :hi';
      }
    }
    return {
      ...(gsi ? { IndexName: gsi.name } : {}),
      KeyConditionExpression: expression,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ScanIndexForward: args.forward !== false,
      ...(args.consistent ? { ConsistentRead: true } : {}),
      keyAttributes: gsi ? ['pk', 'sk', gsi.pk, gsi.sk] : ['pk', 'sk'],
    };
  }

  async query(args: QueryArgs): Promise<QueryResult> {
    const { keyAttributes, ...base } = this.keyCondition(args);
    const want = args.limit;
    if (want !== undefined && want < 1) throw new Error('limit must be at least 1');
    const items: TableItem[] = [];
    let startKey: Record<string, unknown> | undefined = args.cursor ? decodeCursor(args.cursor, keyAttributes) : undefined;
    // Ask for one extra item so a cursor is returned only when more really remain.
    do {
      let out;
      try {
        out = await this.client.send(
          new QueryCommand({
            TableName: this.tableName,
            ...base,
            ...(startKey ? { ExclusiveStartKey: startKey } : {}),
            ...(want !== undefined ? { Limit: want + 1 - items.length } : {}),
          }),
        );
      } catch (error) {
        // A well-formed key from another partition or index is refused by the service itself.
        if (args.cursor && (error as { name?: string }).name === 'ValidationException') throw new InvalidCursorError();
        throw error;
      }
      items.push(...((out.Items ?? []) as TableItem[]));
      startKey = out.LastEvaluatedKey;
    } while (startKey && (want === undefined || items.length < want + 1));
    if (want === undefined || items.length <= want) return { items };
    const page = items.slice(0, want);
    const last = page[page.length - 1];
    if (!last) return { items: page };
    return { items: page, cursor: encodeCursor(Object.fromEntries(keyAttributes.map((k) => [k, last[k]]))) };
  }

  async count(args: CountArgs): Promise<number> {
    const { keyAttributes: _unused, ...base } = this.keyCondition(args);
    void _unused;
    let total = 0;
    let startKey: Record<string, unknown> | undefined;
    do {
      const out = await this.client.send(
        new QueryCommand({ TableName: this.tableName, ...base, Select: 'COUNT', ...(startKey ? { ExclusiveStartKey: startKey } : {}) }),
      );
      total += out.Count ?? 0;
      startKey = out.LastEvaluatedKey;
    } while (startKey);
    return total;
  }

  async transact(ops: readonly TransactOp[]): Promise<void> {
    if (ops.length === 0) return;
    if (ops.length > MAX_TRANSACT_OPS) throw new Error(`a transaction holds at most ${MAX_TRANSACT_OPS} operations`);
    const items: NonNullable<TransactWriteCommandInput['TransactItems']> = ops.map((op, i) => {
      const attrs: Attrs = { names: {}, values: {} };
      const p = `c${i}`;
      switch (op.kind) {
        case 'put': {
          const expr = withCondition(op.condition, p, attrs);
          return {
            Put: {
              TableName: this.tableName,
              Item: op.item,
              ...(expr ? { ConditionExpression: expr } : {}),
              ...(nonEmpty(attrs.names) ? { ExpressionAttributeNames: attrs.names } : {}),
              ...(nonEmpty(attrs.values) ? { ExpressionAttributeValues: attrs.values } : {}),
            },
          };
        }
        case 'delete': {
          const expr = withCondition(op.condition, p, attrs);
          return {
            Delete: {
              TableName: this.tableName,
              Key: { pk: op.key.pk, sk: op.key.sk },
              ...(expr ? { ConditionExpression: expr } : {}),
              ...(nonEmpty(attrs.names) ? { ExpressionAttributeNames: attrs.names } : {}),
              ...(nonEmpty(attrs.values) ? { ExpressionAttributeValues: attrs.values } : {}),
            },
          };
        }
        case 'conditionCheck': {
          const expr = conditionExpression(op.condition, attrs, p);
          return {
            ConditionCheck: {
              TableName: this.tableName,
              Key: { pk: op.key.pk, sk: op.key.sk },
              ConditionExpression: expr,
              ExpressionAttributeNames: attrs.names,
              ExpressionAttributeValues: attrs.values,
            },
          };
        }
        case 'increment': {
          const expr = withCondition(op.condition, p, attrs);
          attrs.names['#inc'] = op.attribute;
          attrs.values[':by'] = op.by;
          attrs.values[':zero'] = 0;
          return {
            Update: {
              TableName: this.tableName,
              Key: { pk: op.key.pk, sk: op.key.sk },
              UpdateExpression: 'SET #inc = if_not_exists(#inc, :zero) + :by',
              ...(expr ? { ConditionExpression: expr } : {}),
              ExpressionAttributeNames: attrs.names,
              ExpressionAttributeValues: attrs.values,
            },
          };
        }
      }
    });
    try {
      await this.client.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (error) {
      if (error instanceof TransactionCanceledException) {
        const reasons = ops.map((_, i) => reasonOf(error.CancellationReasons?.[i]?.Code));
        throw new TransactionCancelledError(reasons);
      }
      throw error;
    }
  }

  async increment(key: ItemKey, attribute: string, by: number): Promise<number> {
    const out = await this.client.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { pk: key.pk, sk: key.sk },
        UpdateExpression: 'SET #a = if_not_exists(#a, :zero) + :by',
        ExpressionAttributeNames: { '#a': attribute },
        ExpressionAttributeValues: { ':by': by, ':zero': 0 },
        ReturnValues: 'UPDATED_NEW',
      }),
    );
    const value = out.Attributes?.[attribute];
    if (typeof value !== 'number') throw new Error('increment did not return a number');
    return value;
  }
}
