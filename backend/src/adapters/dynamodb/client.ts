// The only place a DynamoDB client is constructed (stack-conventions: "Nothing else constructs a client").
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export interface DynamoClientConfig {
  region?: string;
  /** Set only for DynamoDB Local; omit for AWS. */
  endpoint?: string;
}

/** Dummy credentials for DynamoDB Local, which ignores them but the SDK insists on having some. */
const LOCAL_CREDENTIALS = { accessKeyId: 'local', secretAccessKey: 'local' } as const;

/** The low-level client, used for table administration (create, describe, delete). */
export function createDynamoClient(config: DynamoClientConfig = {}): DynamoDBClient {
  return new DynamoDBClient({
    region: config.region ?? 'us-west-2',
    ...(config.endpoint ? { endpoint: config.endpoint, credentials: LOCAL_CREDENTIALS } : {}),
  });
}

export function createDocumentClient(config: DynamoClientConfig = {}): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(createDynamoClient(config), { marshallOptions: { removeUndefinedValues: true } });
}
