import { describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { runDoorGatingSuite } from './doorGating.suite.ts';

runDoorGatingSuite('in-memory table', { table: async () => ({ dispose: async () => undefined }) });

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runDoorGatingSuite('DynamoDB Local', { table: freshDynamoTable });
});
