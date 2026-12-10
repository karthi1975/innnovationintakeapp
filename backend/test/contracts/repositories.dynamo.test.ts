import { describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from './dynamoEnv.ts';
import { runRepositoryContract } from './repositories.contract.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runRepositoryContract('DynamoDB Local', freshDynamoTable);
});
