// DynamoDB Local for the contract tests. Set DYNAMODB_LOCAL_ENDPOINT (npm run test:contracts does) to run them;
// without it they are skipped, so the ordinary `npm run test:run` needs no Docker.
import { afterAll, beforeAll } from 'vitest';
import { createDocumentClient, createDynamoClient } from '../../src/adapters/dynamodb/client.ts';
import { DynamoItemTable } from '../../src/adapters/dynamodb/DynamoItemTable.ts';
import { dropTable, ensureTable } from '../../src/adapters/dynamodb/tableAdmin.ts';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import { tableName } from '../../src/adapters/table/schema.ts';
import { endpointOf, installNetworkGuard } from '../../src/local/networkGuard.ts';

export const DYNAMO_ENDPOINT = process.env['DYNAMODB_LOCAL_ENDPOINT'];

/** Only the DynamoDB Local endpoint may be reached from a contract test (ARCH "Network boundary"). */
export function guardToDynamoLocal(): void {
  let uninstall: (() => void) | undefined;
  beforeAll(() => {
    if (DYNAMO_ENDPOINT) uninstall = installNetworkGuard([endpointOf(DYNAMO_ENDPOINT)]);
  });
  afterAll(() => uninstall?.());
}

/** A fresh table, created from schema.ts, dropped on dispose. Contract tests never touch the dev data. */
export async function freshDynamoTable(): Promise<{ table: ItemTable; name: string; dispose: () => Promise<void> }> {
  if (!DYNAMO_ENDPOINT) throw new Error('DYNAMODB_LOCAL_ENDPOINT is not set');
  const name = tableName(`contract-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const low = createDynamoClient({ endpoint: DYNAMO_ENDPOINT });
  await ensureTable(low, name);
  const table = new DynamoItemTable(createDocumentClient({ endpoint: DYNAMO_ENDPOINT }), name);
  return { table, name, dispose: () => dropTable(low, name) };
}
