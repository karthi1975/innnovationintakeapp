import { describe, expect, it, vi } from 'vitest';
import type { LlmRequest, SecretProvider } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { OpenAiCompatibleClient, compatibleSettingsFrom } from '../../src/adapters/openai/OpenAiCompatibleClient.ts';
import { OPENAI_BASE_URL } from '../../src/adapters/openai/OpenAiHipaaClient.ts';

// Not a real key. The markers let the leak checks find it, the prompt, the reply and the reasoning text.
const FAKE_KEY = 'sk-test-KEYMARKER-0000000000000000';
const BASE = 'https://inference.do-ai.run';
const MODEL = 'openai-gpt-oss-120b';
const secrets = (value: string | null): SecretProvider => ({ get: async (name) => (name === 'LLM_API_KEY' ? value : null) });
const noSleep = async (): Promise<void> => undefined;

const REQUEST: LlmRequest = {
  task: 'prefill',
  promptVersion: 'prefill@1',
  messages: [
    { role: 'system', content: 'be brief' },
    { role: 'user', content: 'PROMPTMARKER hello' },
  ],
  jsonSchema: { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } },
  mode: 'json_schema',
};

const reply = (message: Record<string, unknown>, finish = 'stop', usage: Record<string, unknown> = { prompt_tokens: 12, completion_tokens: 80 }): Response =>
  new Response(JSON.stringify({ model: MODEL, choices: [{ finish_reason: finish, message }], usage }), { status: 200, headers: { 'content-type': 'application/json' } });
const okBody = (content: unknown = { ok: true }): Response => reply({ content: JSON.stringify(content) });
const status = (code: number): Response => new Response(JSON.stringify({ error: { message: 'RESPONSEMARKER' } }), { status: code });

function client(fetchFn: typeof fetch, extra: Partial<ConstructorParameters<typeof OpenAiCompatibleClient>[0]> = {}): OpenAiCompatibleClient {
  return new OpenAiCompatibleClient({ secrets: secrets(FAKE_KEY), baseUrl: BASE, model: MODEL, fetch: fetchFn, sleep: noSleep, ...extra });
}
const bodyOf = (init: RequestInit | undefined): Record<string, unknown> => JSON.parse(String(init?.body)) as Record<string, unknown>;

describe('OpenAiCompatibleClient: the request', () => {
  it('posts to the chat path under the base URL, with redirects refused, temperature 0 and the schema format', async () => {
    const f = vi.fn(async () => okBody());
    const r = await client(f as unknown as typeof fetch).generate(REQUEST);
    expect(r.json).toEqual({ ok: true });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://inference.do-ai.run/v1/chat/completions');
    expect(init.redirect).toBe('error');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['authorization']).toBe(`Bearer ${FAKE_KEY}`);
    const body = bodyOf(init);
    expect(body['model']).toBe(MODEL);
    expect(body['temperature']).toBe(0);
    expect(body['response_format']).toEqual({ type: 'json_schema', json_schema: { name: 'prefill_result', strict: true, schema: REQUEST.jsonSchema } });
  });

  it('sends json_object when the request says so', async () => {
    const f = vi.fn(async () => okBody());
    await client(f as unknown as typeof fetch).generate({ ...REQUEST, mode: 'json_object' });
    expect(bodyOf((f.mock.calls[0] as unknown as [string, RequestInit])[1])['response_format']).toEqual({ type: 'json_object' });
  });

  it('adds the reasoning allowance to the task cap, only on this profile, capped at 32768', async () => {
    const sent: unknown[] = [];
    const f = (async (_u: string, init?: RequestInit) => {
      sent.push(bodyOf(init)['max_tokens']);
      return okBody();
    }) as unknown as typeof fetch;
    await client(f).generate({ ...REQUEST, maxOutputTokens: 600 });
    await client(f).generate(REQUEST); // no cap given: 4096 + 4096
    await client(f, { reasoningAllowanceTokens: 0 }).generate({ ...REQUEST, maxOutputTokens: 600 });
    await client(f, { reasoningAllowanceTokens: 16_384 }).generate({ ...REQUEST, maxOutputTokens: 99_999 }); // clamped to 4096 first
    await client(f, { reasoningAllowanceTokens: 16_384 }).generate({ ...REQUEST, maxOutputTokens: 4096 });
    expect(sent).toEqual([600 + 4096, 4096 + 4096, 600, 4096 + 16_384, 4096 + 16_384]);
  });

  it('the University client adds no allowance (same cap as before)', async () => {
    const { OpenAiHipaaClient } = await import('../../src/adapters/openai/OpenAiHipaaClient.ts');
    const sent: unknown[] = [];
    const f = (async (_u: string, init?: RequestInit) => {
      sent.push(bodyOf(init)['max_tokens']);
      return okBody();
    }) as unknown as typeof fetch;
    await new OpenAiHipaaClient({ secrets: { get: async () => FAKE_KEY }, fetch: f }).generate({ ...REQUEST, maxOutputTokens: 600 });
    expect(sent).toEqual([600]);
  });

  it('refuses a request that names another model, before any network call', async () => {
    const f = vi.fn(async () => okBody());
    await expect(client(f as unknown as typeof fetch).generate({ ...REQUEST, model: 'something-else' })).rejects.toMatchObject({ errorCode: 'not_configured' });
    expect(f).not.toHaveBeenCalled();
    await client(f as unknown as typeof fetch).generate({ ...REQUEST, model: MODEL });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('with no usable key, fails not_configured and calls nothing', async () => {
    const f = vi.fn(async () => okBody());
    for (const value of [null, '', '   ', 'has space', 'tab\tkey']) {
      await expect(new OpenAiCompatibleClient({ secrets: secrets(value), baseUrl: BASE, model: MODEL, fetch: f as unknown as typeof fetch }).generate(REQUEST)).rejects.toMatchObject({ errorCode: 'not_configured' });
    }
    expect(f).not.toHaveBeenCalled();
  });

  it('reads the key under the name LLM_API_KEY and never the University name', async () => {
    const asked: string[] = [];
    const f = vi.fn(async () => okBody());
    const spy: SecretProvider = { get: async (name) => (asked.push(name), FAKE_KEY) };
    await new OpenAiCompatibleClient({ secrets: spy, baseUrl: BASE, model: MODEL, fetch: f as unknown as typeof fetch }).generate(REQUEST);
    expect(asked).toEqual(['LLM_API_KEY']);
  });
});

describe('OpenAiCompatibleClient: the University host is refused', () => {
  it.each([OPENAI_BASE_URL, 'https://us.api.openai.com', 'https://US.API.OPENAI.COM', 'https://us.api.openai.com:443', 'https://user@us.api.openai.com/'])(
    'the constructor throws for %s and the message does not echo it',
    (url) => {
      let message = '';
      try {
        new OpenAiCompatibleClient({ secrets: secrets(FAKE_KEY), baseUrl: url, model: MODEL });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).not.toBe('');
      expect(message).not.toContain('user@');
    },
  );

  it('refuses http, a /v1 suffix, a path, a query and another port', () => {
    for (const url of ['http://inference.do-ai.run', 'https://inference.do-ai.run/v1', 'https://inference.do-ai.run/api', 'https://inference.do-ai.run?x=1', 'https://inference.do-ai.run:8443', 'not a url']) {
      expect(() => new OpenAiCompatibleClient({ secrets: secrets(FAKE_KEY), baseUrl: url, model: MODEL }), url).toThrow();
    }
  });

  it('accepts one trailing slash', async () => {
    const f = vi.fn(async () => okBody());
    await new OpenAiCompatibleClient({ secrets: secrets(FAKE_KEY), baseUrl: `${BASE}/`, model: MODEL, fetch: f as unknown as typeof fetch }).generate(REQUEST);
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('https://inference.do-ai.run/v1/chat/completions');
  });
});

describe('OpenAiCompatibleClient: the reply', () => {
  it('reads only the content; the reasoning field never reaches the result, an error or a log', async () => {
    const REASON = 'REASONINGMARKER-private-working-text';
    const logs: unknown[][] = [];
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a)));
    try {
      const withReasoning = (finish: string, content: unknown) => reply({ content, reasoning: REASON, reasoning_content: REASON }, finish);
      const ok = await client((async () => withReasoning('stop', JSON.stringify({ ok: true }))) as unknown as typeof fetch).generate(REQUEST);
      expect(JSON.stringify(ok)).not.toContain('REASONINGMARKER');
      expect(ok.json).toEqual({ ok: true });
      expect(ok.usage).toEqual({ inputTokens: 12, outputTokens: 80 });
      expect(ok.model).toBe(MODEL);
      // The reasoning text is the only content: it must not be used in its place.
      const onlyReasoning = reply({ reasoning: JSON.stringify({ ok: true }), reasoning_content: JSON.stringify({ ok: true }) });
      const e1 = await client((async () => onlyReasoning) as unknown as typeof fetch).generate(REQUEST).catch((e: unknown) => e);
      expect(e1).toMatchObject({ errorCode: 'invalid_output' });
      const e2 = await client((async () => withReasoning('length', '{"ok"')) as unknown as typeof fetch).generate(REQUEST).catch((e: unknown) => e);
      expect(String((e2 as Error).message)).not.toContain('REASONINGMARKER');
      expect(JSON.stringify(e2)).not.toContain('REASONINGMARKER');
      expect(JSON.stringify(logs)).not.toContain('REASONINGMARKER');
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });

  it('finish_reason length is invalid_output even when the content parses', async () => {
    const f = (async () => reply({ content: JSON.stringify({ ok: true }) }, 'length')) as unknown as typeof fetch;
    await expect(client(f).generate(REQUEST)).rejects.toMatchObject({ errorCode: 'invalid_output' });
  });

  it('missing, null, non-string or non-JSON content is invalid_output', async () => {
    for (const message of [{}, { content: null }, { content: 42 }, { content: { ok: true } }, { content: 'not json' }, { content: '' }]) {
      await expect(client((async () => reply(message)) as unknown as typeof fetch).generate(REQUEST), JSON.stringify(message)).rejects.toMatchObject({ errorCode: 'invalid_output' });
    }
    const noChoices = (async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })) as unknown as typeof fetch;
    await expect(client(noChoices).generate(REQUEST)).rejects.toMatchObject({ errorCode: 'invalid_output' });
    const notJson = (async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch;
    await expect(client(notJson).generate(REQUEST)).rejects.toMatchObject({ errorCode: 'invalid_output' });
  });
});

describe('OpenAiCompatibleClient: errors and retries', () => {
  it.each([
    [401, 'not_configured'],
    [403, 'not_configured'],
    [400, 'unavailable'],
    [404, 'unavailable'],
    [429, 'rate_limited'],
    [500, 'unavailable'],
    [503, 'unavailable'],
  ])('status %i ends as %s with a code only', async (code, expected) => {
    const f = vi.fn(async () => status(code));
    const error = await client(f as unknown as typeof fetch, { maxRetries: 1 }).generate(REQUEST).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmError);
    expect((error as LlmError).errorCode).toBe(expected);
    const text = `${(error as Error).message} ${JSON.stringify(error)}`;
    for (const marker of ['RESPONSEMARKER', 'PROMPTMARKER', 'KEYMARKER']) expect(text).not.toContain(marker);
    // 401, 403 and the other 4xx are not retried; 429 and 5xx are.
    expect(f).toHaveBeenCalledTimes(code === 429 || code >= 500 ? 2 : 1);
  });

  it('429 then 200 succeeds after one retry', async () => {
    const f = vi.fn().mockResolvedValueOnce(status(429)).mockResolvedValueOnce(okBody());
    const r = await client(f as unknown as typeof fetch).generate(REQUEST);
    expect(r.json).toEqual({ ok: true });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('a network failure is retried, then ends unavailable', async () => {
    const f = vi.fn(async () => {
      throw new TypeError('fetch failed NETWORKMARKER');
    });
    const error = await client(f as unknown as typeof fetch, { maxRetries: 2 }).generate(REQUEST).catch((e: unknown) => e);
    expect(error).toMatchObject({ errorCode: 'unavailable' });
    expect(JSON.stringify(error) + String((error as Error).message)).not.toContain('NETWORKMARKER');
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('a task deadline sets the attempts, and a time-out is retried only with a deadline', async () => {
    const hang = (): typeof fetch =>
      ((_u: string, init?: RequestInit) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)))) as unknown as typeof fetch;
    vi.useFakeTimers();
    try {
      let f = vi.fn(hang());
      let p = client(f as unknown as typeof fetch, { timeoutMs: 1000 }).generate(REQUEST).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(1001);
      expect(await p).toMatchObject({ errorCode: 'timeout' });
      expect(f).toHaveBeenCalledTimes(1);

      f = vi.fn(hang());
      p = client(f as unknown as typeof fetch).generate({ ...REQUEST, deadline: { attemptMs: 500, retries: 1 } }).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await p).toMatchObject({ errorCode: 'timeout' });
      expect(f).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('compatibleSettingsFrom', () => {
  const read = (values: Record<string, string>) => (name: string): string | undefined => values[name];
  const GOOD = { LLM_BASE_URL: BASE, LLM_MODEL: MODEL };

  it('reads the base URL, model and defaults', () => {
    expect(compatibleSettingsFrom(read(GOOD))).toEqual({ baseUrl: BASE, host: 'inference.do-ai.run', model: MODEL, responseFormat: 'json_schema', reasoningAllowanceTokens: 4096 });
    expect(compatibleSettingsFrom(read({ ...GOOD, LLM_RESPONSE_FORMAT: 'json_object', LLM_REASONING_ALLOWANCE_TOKENS: '0', LLM_PROVIDER: 'openaiCompatible' }))).toMatchObject({ responseFormat: 'json_object', reasoningAllowanceTokens: 0 });
  });

  it('refuses each bad or missing setting, naming it and never echoing a value', () => {
    const cases: [Record<string, string>, RegExp][] = [
      [{ LLM_MODEL: MODEL }, /LLM_BASE_URL/],
      [{ LLM_BASE_URL: BASE }, /LLM_MODEL/],
      [{ ...GOOD, LLM_BASE_URL: 'https://inference.do-ai.run/v1' }, /LLM_BASE_URL.*\/v1\/chat\/completions/],
      [{ ...GOOD, LLM_BASE_URL: 'https://us.api.openai.com/v1' }, /LLM_BASE_URL/],
      [{ ...GOOD, LLM_BASE_URL: 'http://inference.do-ai.run' }, /LLM_BASE_URL/],
      [{ ...GOOD, LLM_MODEL: 'bad model!' }, /LLM_MODEL/],
      [{ ...GOOD, LLM_RESPONSE_FORMAT: 'text' }, /LLM_RESPONSE_FORMAT/],
      [{ ...GOOD, LLM_REASONING_ALLOWANCE_TOKENS: '16385' }, /LLM_REASONING_ALLOWANCE_TOKENS/],
      [{ ...GOOD, LLM_REASONING_ALLOWANCE_TOKENS: '-1' }, /LLM_REASONING_ALLOWANCE_TOKENS/],
      [{ ...GOOD, LLM_REASONING_ALLOWANCE_TOKENS: 'abc' }, /LLM_REASONING_ALLOWANCE_TOKENS/],
      [{ ...GOOD, LLM_PROVIDER: 'anthropic' }, /LLM_PROVIDER/],
    ];
    for (const [values, pattern] of cases) {
      let message = '';
      try {
        compatibleSettingsFrom(read(values));
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message, JSON.stringify(values)).toMatch(pattern);
      for (const v of Object.values(values)) if (v.length > 6 && !message.includes('LLM_')) expect(message).not.toContain(v);
    }
  });
});
