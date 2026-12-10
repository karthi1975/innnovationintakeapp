import { describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from './dynamoEnv.ts';
import { runItemTableContract } from './itemTable.contract.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runItemTableContract('DynamoItemTable on DynamoDB Local', freshDynamoTable);
});
