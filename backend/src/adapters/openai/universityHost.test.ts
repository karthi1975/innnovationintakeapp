// S7: "not the University endpoint" is judged on the host as the network sees it: a trailing dot (a fully qualified name) is the same host.
import { describe, expect, it } from 'vitest';
import { CompatibleSettingsError, checkCompatibleBaseUrl } from './OpenAiCompatibleClient.ts';

describe('the University host is refused however it is written (S7)', () => {
  it.each(['https://us.api.openai.com', 'https://us.api.openai.com.', 'https://us.api.openai.com..', 'https://US.API.OPENAI.COM.', 'https://us.api.openai.com.:443'])('refuses %s', (url) => {
    expect(() => checkCompatibleBaseUrl(url)).toThrow(CompatibleSettingsError);
  });

  it('keeps accepting another host, and a trailing dot is dropped from the one it returns', () => {
    expect(checkCompatibleBaseUrl('https://inference.do-ai.run')).toEqual({ baseUrl: 'https://inference.do-ai.run', host: 'inference.do-ai.run' });
    expect(checkCompatibleBaseUrl('https://inference.do-ai.run.').host).toBe('inference.do-ai.run');
  });
});
