export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Local run settings. Everything has a default that matches docker-compose.local.yml and the Vite proxy.
import { tableName } from '../adapters/table/schema.ts';
import { endpointOf, type AllowedEndpoint } from './networkGuard.ts';

export interface LocalConfig {
  dynamoEndpoint: string;
  dynamoAllowed: AllowedEndpoint;
  stage: string;
  table: string;
  host: '127.0.0.1';
  port: number;
  /** Where uploaded files are kept; unset means the repository's `.local/blobs`. Lets a second run keep its own files. */
  blobRoot?: string;
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function loadLocalConfig(env: NodeJS.ProcessEnv = process.env): LocalConfig {
  const dynamoEndpoint = env['LOCAL_DYNAMODB_ENDPOINT'] ?? 'http://127.0.0.1:8000';
  const allowed = endpointOf(dynamoEndpoint);
  // Fail closed: the local run never talks to a real AWS table.
  if (!LOOPBACK.has(allowed.host)) throw new Error('LOCAL_DYNAMODB_ENDPOINT must point at this machine (127.0.0.1).');
  const stage = env['LOCAL_STAGE'] ?? 'local';
  const port = Number(env['LOCAL_API_PORT'] ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('LOCAL_API_PORT must be a port number.');
  const blobRoot = env['LOCAL_BLOB_ROOT'];
  return { dynamoEndpoint, dynamoAllowed: allowed, stage, table: tableName(stage), host: '127.0.0.1', port, ...(blobRoot !== undefined && blobRoot !== '' ? { blobRoot } : {}) };
}
