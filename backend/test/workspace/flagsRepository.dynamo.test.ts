import { describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { runFlagsContract } from './flagsRepository.contract.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local (flags)', () => {
  guardToDynamoLocal();
  runFlagsContract('DynamoDB Local', freshDynamoTable);
});
