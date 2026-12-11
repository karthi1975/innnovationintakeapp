// Door routes and the DoorStore, on the in-memory table and (when DYNAMODB_LOCAL_ENDPOINT is set) on DynamoDB Local.
import { describe } from 'vitest';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from './dynamoEnv.ts';
import { runDoorsSuite } from './doors.suite.ts';

runDoorsSuite('MemoryItemTable', { table: async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }) });

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runDoorsSuite('DynamoDB Local', { table: freshDynamoTable });
});
