import { afterEach, describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { olderVersionQueues } from './olderVersionQueues.suite.ts';

describe('lists and requests on an earlier version', () => {
  olderVersionQueues(async () => undefined);
});

describe.skipIf(!DYNAMO_ENDPOINT)('lists and requests on an earlier version, on DynamoDB Local', () => {
  guardToDynamoLocal();
  let dispose: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await dispose?.();
    dispose = undefined;
  });
  olderVersionQueues(async () => {
    const fresh = await freshDynamoTable();
    dispose = fresh.dispose;
    return fresh.table;
  });
});
