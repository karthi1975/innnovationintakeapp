import { describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { runAiRepositoryContract } from './aiRepositories.contract.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runAiRepositoryContract('DynamoDB Local', freshDynamoTable);
});
