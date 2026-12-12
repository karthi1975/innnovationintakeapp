// Attachment routes on the in-memory table and (when DYNAMODB_LOCAL_ENDPOINT is set) on DynamoDB Local.
import { describe } from 'vitest';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../contracts/dynamoEnv.ts';
import { runAttachmentsSuite } from './attachments.suite.ts';
import { runSubmitterFilesSuite } from './submitterFiles.suite.ts';

runAttachmentsSuite('MemoryItemTable', { table: async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }) });

runSubmitterFilesSuite('MemoryItemTable', { table: async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }) });

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runAttachmentsSuite('DynamoDB Local', { table: freshDynamoTable });
  runSubmitterFilesSuite('DynamoDB Local', { table: freshDynamoTable });
});
