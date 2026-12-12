import { describe } from 'vitest';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from './dynamoEnv.ts';
import { runAttachmentContract } from './attachments.contract.ts';

runAttachmentContract('MemoryItemTable', async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }));

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runAttachmentContract('DynamoDB Local', freshDynamoTable);
});
