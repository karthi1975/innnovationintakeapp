// The same suite on the real engine: the version condition of the write is what closes the gap between the check and the write.
// Skipped unless DYNAMODB_LOCAL_ENDPOINT is set. Its own table, dropped at the end.
import { afterAll, beforeAll, describe } from 'vitest';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { makeReviewWorld } from '../review/world.ts';
import type { World } from '../workspace/world.ts';
import { answersAskTests } from './answersAsk.suite.ts';

describe.skipIf(!DYNAMO_ENDPOINT)('a reply is only for the question it was written for (DynamoDB Local)', () => {
  guardToDynamoLocal();
  let w: World;
  let dispose: (() => Promise<void>) | undefined;
  beforeAll(async () => {
    const fresh = await freshDynamoTable();
    dispose = fresh.dispose;
    w = await makeReviewWorld(fresh.table);
  });
  afterAll(async () => dispose?.());
  answersAskTests(() => w);
});
