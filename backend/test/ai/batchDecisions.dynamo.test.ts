import { describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { runBatchSuite } from './batchDecisions.suite.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runBatchSuite('DynamoDB Local', { table: freshDynamoTable });
});
