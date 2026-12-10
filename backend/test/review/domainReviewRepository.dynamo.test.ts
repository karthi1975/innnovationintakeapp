import { describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { runDomainReviewContract } from './domainReviewRepository.contract.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local (domain reviews)', () => {
  guardToDynamoLocal();
  runDomainReviewContract('DynamoDB Local', freshDynamoTable);
});
