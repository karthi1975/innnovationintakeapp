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

  it('has the AI layer of the checks before Send off by default; LOCAL_ITR_CHECKS_AI=on switches it on, off or empty keeps it off', () => {
    expect(loadLocalConfig({}).itrChecksAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_CHECKS_AI: '' }).itrChecksAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_CHECKS_AI: 'off' }).itrChecksAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_CHECKS_AI: 'on' }).itrChecksAi).toBe(true);
  });

  it('is separate from the suggested-answers switch: the checks can be on while suggested answers stay off', () => {
    const c = loadLocalConfig({ LOCAL_ITR_CHECKS_AI: 'on' });
    expect(c.itrChecksAi).toBe(true);
    expect(c.itrAi).toBe(false);
  });

  it('rejects an unknown LOCAL_ITR_CHECKS_AI value with a plain message', () => {
    expect(() => loadLocalConfig({ LOCAL_ITR_CHECKS_AI: 'yes' })).toThrow('LOCAL_ITR_CHECKS_AI must be on or off. "yes" is not one of them.');
  });

  it('rejects both AI switches on together, in words', () => {
    expect(() => loadLocalConfig({ LOCAL_ITR_AI: 'on', LOCAL_ITR_CHECKS_AI: 'on' })).toThrow('cannot both be on yet');
  });

  it('has the domain brief off by default; LOCAL_ITR_BRIEF=on switches it on, off or empty keeps it off', () => {
    expect(loadLocalConfig({}).itrBrief).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_BRIEF: '' }).itrBrief).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_BRIEF: 'off' }).itrBrief).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_BRIEF: 'on' }).itrBrief).toBe(true);
  });

  it('rejects an unknown LOCAL_ITR_BRIEF value with a plain message', () => {
    expect(() => loadLocalConfig({ LOCAL_ITR_BRIEF: 'yes' })).toThrow('LOCAL_ITR_BRIEF must be on or off. "yes" is not one of them.');
  });

  it('composes the brief with either AI switch, and still rejects the two AI switches together', () => {
    expect(loadLocalConfig({ LOCAL_ITR_BRIEF: 'on', LOCAL_ITR_CHECKS_AI: 'on' })).toMatchObject({ itrBrief: true, itrChecksAi: true, itrAi: false });
    expect(loadLocalConfig({ LOCAL_ITR_BRIEF: 'on', LOCAL_ITR_AI: 'on' })).toMatchObject({ itrBrief: true, itrAi: true, itrChecksAi: false });
    expect(() => loadLocalConfig({ LOCAL_ITR_AI: 'on', LOCAL_ITR_CHECKS_AI: 'on', LOCAL_ITR_BRIEF: 'on' })).toThrow('cannot both be on yet');
  });

  it('has the combined insights off by default; LOCAL_ITR_INSIGHTS=on switches them on, off or empty keeps them off', () => {
    expect(loadLocalConfig({}).itrInsights).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_INSIGHTS: '' }).itrInsights).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_INSIGHTS: 'off' }).itrInsights).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_INSIGHTS: 'on' }).itrInsights).toBe(true);
  });

  it('rejects an unknown LOCAL_ITR_INSIGHTS value with a plain message, and composes with the other switches', () => {
    expect(() => loadLocalConfig({ LOCAL_ITR_INSIGHTS: 'yes' })).toThrow('LOCAL_ITR_INSIGHTS must be on or off. "yes" is not one of them.');
    expect(loadLocalConfig({ LOCAL_ITR_INSIGHTS: 'on', LOCAL_ITR_AI: 'on', LOCAL_ITR_BRIEF: 'on' })).toMatchObject({ itrInsights: true, itrAi: true, itrBrief: true });
    expect(() => loadLocalConfig({ LOCAL_ITR_INSIGHTS: 'on', LOCAL_ITR_AI: 'on', LOCAL_ITR_CHECKS_AI: 'on' })).toThrow('cannot both be on yet');
  });

  it('has AI routing adds off by default; LOCAL_ITR_ROUTING_AI=on switches it on, off or empty keeps it off', () => {
    expect(loadLocalConfig({}).itrRoutingAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_ROUTING_AI: '' }).itrRoutingAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_ROUTING_AI: 'off' }).itrRoutingAi).toBe(false);
    expect(loadLocalConfig({ LOCAL_ITR_ROUTING_AI: 'on' }).itrRoutingAi).toBe(true);
  });

  it('rejects an unknown LOCAL_ITR_ROUTING_AI value with a plain message', () => {
    expect(() => loadLocalConfig({ LOCAL_ITR_ROUTING_AI: 'yes' })).toThrow('LOCAL_ITR_ROUTING_AI must be on or off. "yes" is not one of them.');
  });

  it('rejects LOCAL_ITR_ROUTING_AI together with LOCAL_ITR_AI, and allows it with the other switches', () => {
    expect(() => loadLocalConfig({ LOCAL_ITR_ROUTING_AI: 'on', LOCAL_ITR_AI: 'on' })).toThrow('LOCAL_ITR_AI and LOCAL_ITR_ROUTING_AI cannot both be on');
    expect(loadLocalConfig({ LOCAL_ITR_ROUTING_AI: 'off', LOCAL_ITR_AI: 'on' })).toMatchObject({ itrRoutingAi: false, itrAi: true });
    expect(loadLocalConfig({ LOCAL_ITR_ROUTING_AI: 'on', LOCAL_ITR_CHECKS_AI: 'on', LOCAL_ITR_BRIEF: 'on', LOCAL_ITR_INSIGHTS: 'on', LOCAL_ITR_EMBED: 'on' })).toMatchObject({
      itrRoutingAi: true, itrChecksAi: true, itrBrief: true, itrInsights: true, itrEmbed: true,
    });
  });
});
