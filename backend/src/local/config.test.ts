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

  it('has AI-suggested routing answers off by default; LOCAL_ITR_AI=on switches them on, off or empty keeps them off', () => {
    expect(loadLocalConfig({}).itrAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_AI: '' }).itrAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_AI: 'off' }).itrAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_AI: 'on' }).itrAi).toBe(true);
  });

  it('has embeddings off by default; LOCAL_ITR_EMBED=on switches them on, off or empty keeps them off', () => {
    expect(loadLocalConfig({}).itrEmbed).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_EMBED: '' }).itrEmbed).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_EMBED: 'off' }).itrEmbed).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_EMBED: 'on' }).itrEmbed).toBe(true);
  });

  it('rejects an unknown LOCAL_ITR_EMBED value with a plain message', () => {
    expect(() => loadLocalConfig({ LOCAL_ITR_EMBED: 'yes' })).toThrow('LOCAL_ITR_EMBED must be on or off. "yes" is not one of them.');
  });

  it('rejects an unknown LOCAL_ITR_AI value with a plain message', () => {
    expect(() => loadLocalConfig({ LOCAL_ITR_AI: 'yes' })).toThrow('LOCAL_ITR_AI must be on or off. "yes" is not one of them.');
  });
});
