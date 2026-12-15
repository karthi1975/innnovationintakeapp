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

  it('seeds the front door by default, and LOCAL_SEED_PROFILE=classic restores the old seed', () => {
    expect(loadLocalConfig({}).seedProfile).toBe('frontDoor');
    expect(loadLocalConfig({ LOCAL_SEED_PROFILE: '' }).seedProfile).toBe('frontDoor');
    expect(loadLocalConfig({ LOCAL_SEED_PROFILE: 'frontDoor' }).seedProfile).toBe('frontDoor');
    expect(loadLocalConfig({ LOCAL_SEED_PROFILE: 'classic' }).seedProfile).toBe('classic');
  });

  it('rejects an unknown seed profile with a plain message', () => {
    expect(() => loadLocalConfig({ LOCAL_SEED_PROFILE: 'demo' })).toThrow('LOCAL_SEED_PROFILE must be frontDoor or classic. "demo" is not one of them.');
  });
});
