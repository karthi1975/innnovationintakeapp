// Creates, checks and drops the table from `schema.ts` (local runs and contract tests; CDK does the same in the cloud).
import {
  CreateTableCommand,
  DeleteTableCommand,
  DescribeTableCommand,
  ListTablesCommand,
  ResourceNotFoundException,
  type DynamoDBClient,
  type GlobalSecondaryIndex,
} from '@aws-sdk/client-dynamodb';
import { BILLING_MODE, GSIS } from '../table/schema.ts';

export async function tableExists(client: DynamoDBClient, tableName: string): Promise<boolean> {
  try {
    await client.send(new DescribeTableCommand({ TableName: tableName }));
    return true;
  } catch (error) {
    if (error instanceof ResourceNotFoundException) return false;
    throw error;
  }
}

/** Creates the table if missing. Returns true when it created one. */
export async function ensureTable(client: DynamoDBClient, tableName: string): Promise<boolean> {
  if (await tableExists(client, tableName)) return false;
  const attributeNames = ['pk', 'sk', ...GSIS.flatMap((g) => [g.pk, g.sk])];
  const indexes: GlobalSecondaryIndex[] = GSIS.map((g) => ({
    IndexName: g.name,
    KeySchema: [
      { AttributeName: g.pk, KeyType: 'HASH' },
      { AttributeName: g.sk, KeyType: 'RANGE' },
    ],
    Projection: { ProjectionType: g.projection, NonKeyAttributes: [...g.projectedAttributes] },
  }));
  await client.send(
    new CreateTableCommand({
      TableName: tableName,
      BillingMode: BILLING_MODE,
      AttributeDefinitions: attributeNames.map((AttributeName) => ({ AttributeName, AttributeType: 'S' })),
      KeySchema: [
        { AttributeName: 'pk', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' },
      ],
      GlobalSecondaryIndexes: indexes,
    }),
  );
  return true;
}

export async function dropTable(client: DynamoDBClient, tableName: string): Promise<void> {
  try {
    await client.send(new DeleteTableCommand({ TableName: tableName }));
  } catch (error) {
    if (!(error instanceof ResourceNotFoundException)) throw error;
  }
}

/** True when ListTables answers (the container is up and ready). */
export async function isReachable(client: DynamoDBClient): Promise<boolean> {
  try {
    await client.send(new ListTablesCommand({ Limit: 1 }));
    return true;
  } catch {
    return false;
  }
}
