import { describe, expect, it } from 'vitest';
import { loadLocalConfig } from './config.ts';

describe('local config', () => {
  it('has no blob folder by default, so the run keeps its files in .local/blobs', () => {
    expect(loadLocalConfig({}).blobRoot).toBeUndefined();
  });

  it('takes a separate blob folder and a separate port and table endpoint, so a second run keeps its own data', () => {
    const c = loadLocalConfig({ LOCAL_BLOB_ROOT: '/tmp/other-blobs', LOCAL_API_PORT: '3111', LOCAL_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8123' });
    expect(c).toMatchObject({ blobRoot: '/tmp/other-blobs', port: 3111, dynamoAllowed: { host: '127.0.0.1', port: 8123 } });
  });
});
