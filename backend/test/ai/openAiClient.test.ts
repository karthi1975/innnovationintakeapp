import { describe, expect, it, vi } from 'vitest';
import type { LlmRequest, SecretProvider } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { ForbiddenEndpointError, OPENAI_BASE_URL, OpenAiHipaaClient, assertAllowedBaseUrl, openAiSettingsFromEnv } from '../../src/adapters/openai/OpenAiHipaaClient.ts';

// Not a real key; only has to look like a header value. The markers let the leak checks find it.
const FAKE_KEY = 'sk-test-KEYMARKER-0000000000000000';
const secrets = (value: string | null): SecretProvider => ({ get: async (name) => (name === 'OPEN_AI_API_KEY' ? value : null) });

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

const okBody = (content: unknown = { ok: true }): Response =>
  new Response(JSON.stringify({ model: 'gpt-4o-2024-08-06', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 12, completion_tokens: 3 } }), { status: 200, headers: { 'content-type': 'application/json' } });
const status = (code: number): Response => new Response(JSON.stringify({ error: { type: 'x', message: 'RESPONSEMARKER' } }), { status: code });

const noSleep = async (): Promise<void> => undefined;

describe('endpoint guard (fail closed)', () => {
  const REFUSED = [
    'http://us.api.openai.com/v1',
    'https://api.openai.com/v1',
    'https://eu.api.openai.com/v1',
    'https://us.api.openai.com.evil.com/v1',
    'https://evil.com/us.api.openai.com/v1',
    'https://us.api.openai.com@evil.com/v1',
    'https://evil.com@us.api.openai.com/v1',
    'https://user:pw@us.api.openai.com/v1',
    'https://us.api.openai.com:8443/v1',
    'https://us.api.openai.com:443/v1',
    'https://us.api.openai.com/v2',
    'https://us.api.openai.com/',
    'https://us.api.openai.com',
    'https://us.api.openai.com/v1/',
    'https://us.api.openai.com/v1/..',
    'https://us.api.openai.com/v1/../v2',
    'https://us.api.openai.com/v1/evil',
    'https://us.api.openai.com/v1//',
    'https://us.api.openai.com/v1?x=1',
    'https://us.api.openai.com/v1#frag',
    'https://us.api.openai.com/v1 ',
    ' https://us.api.openai.com/v1',
    'HTTPS://US.API.OPENAI.COM/v1',
    'https://us.api.openai.com\\@evil.com/v1',
    'https://us.api.openai.com/v1%2f..%2f',
    'ftp://us.api.openai.com/v1',
    'localhost',
    '',
    'not a url',
  ];

  it.each(REFUSED)('refuses %j', (url) => {
    expect(() => assertAllowedBaseUrl(url)).toThrow(ForbiddenEndpointError);
    expect(() => new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), baseUrl: url })).toThrow(ForbiddenEndpointError);
  });

  it('accepts exactly the pinned URL', () => {
    expect(OPENAI_BASE_URL).toBe('https://us.api.openai.com/v1');
    expect(() => assertAllowedBaseUrl('https://us.api.openai.com/v1')).not.toThrow();
  });

  it('refuses an OPENAI_BASE_URL environment override that points anywhere else', () => {
    expect(() => openAiSettingsFromEnv({ OPENAI_BASE_URL: 'https://api.openai.com/v1' })).toThrow(ForbiddenEndpointError);
    expect(() => openAiSettingsFromEnv({ OPENAI_BASE_URL: 'http://127.0.0.1:9999/v1' })).toThrow(ForbiddenEndpointError);
    expect(openAiSettingsFromEnv({ OPENAI_BASE_URL: 'https://us.api.openai.com/v1' }).baseUrl).toBe(OPENAI_BASE_URL);
  });

  it('never leaks the offending URL text beyond its host in the error', () => {
    try {
      assertAllowedBaseUrl('https://user:SECRETPW@evil.com/v1');
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain('SECRETPW');
    }
  });
});

describe('settings from the environment', () => {
  it('defaults to gpt-4o and the configured structured-output mode', () => {
    expect(openAiSettingsFromEnv({}).model).toBe('gpt-4o');
    expect(openAiSettingsFromEnv({ OPENAI_MODEL: 'gpt-4o-mini' }).model).toBe('gpt-4o-mini');
    expect(openAiSettingsFromEnv({ OPENAI_RESPONSE_FORMAT: 'json_object' }).responseFormat).toBe('json_object');
    expect(openAiSettingsFromEnv({ OPENAI_RESPONSE_FORMAT: 'json_schema' }).responseFormat).toBe('json_schema');
  });

  it('refuses an unknown structured-output mode instead of switching silently', () => {
    expect(() => openAiSettingsFromEnv({ OPENAI_RESPONSE_FORMAT: 'text' })).toThrow(/OPENAI_RESPONSE_FORMAT/);
  });
});

describe('OpenAiHipaaClient.generate', () => {
  it('posts to the pinned URL with the key, no redirects, and the strict json_schema format', async () => {
    const fetchFn = vi.fn(async () => okBody());
    const client = new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep });
    const res = await client.generate(REQUEST);
    expect(res.json).toEqual({ ok: true });
    expect(res.model).toBe('gpt-4o-2024-08-06');
    expect(res.usage).toEqual({ inputTokens: 12, outputTokens: 3 });
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://us.api.openai.com/v1/chat/completions');
    expect(init.redirect).toBe('error');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['authorization']).toBe(`Bearer ${FAKE_KEY}`);
    const body = JSON.parse(String(init.body)) as { model: string; response_format: { type: string; json_schema: { strict: boolean; schema: unknown } } };
    expect(body.model).toBe('gpt-4o');
    expect(body.response_format.type).toBe('json_schema');
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.response_format.json_schema.schema).toEqual(REQUEST.jsonSchema);
  });

  it('uses json_object when asked and sends no schema', async () => {
    const fetchFn = vi.fn(async () => okBody());
    await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn }).generate({ ...REQUEST, mode: 'json_object' });
    const body = JSON.parse(String((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { response_format: unknown };
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('fails not_configured without calling the network when there is no key', async () => {
    const fetchFn = vi.fn(async () => okBody());
    for (const value of [null, '', '   ', 'has a space', 'line\nbreak']) {
      const err = await new OpenAiHipaaClient({ secrets: secrets(value), fetch: fetchFn }).generate(REQUEST).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(LlmError);
      expect((err as LlmError).errorCode).toBe('not_configured');
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'not_configured'],
    [403, 'not_configured'],
    [400, 'unavailable'],
    [404, 'unavailable'],
  ])('maps HTTP %i to %s without retrying', async (code, expected) => {
    const fetchFn = vi.fn(async () => status(code));
    const err = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).generate(REQUEST).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe(expected);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('retries 429 and 5xx a bounded number of times, then reports rate_limited / unavailable', async () => {
    const f429 = vi.fn(async () => status(429));
    const e1 = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: f429, sleep: noSleep, maxRetries: 2 }).generate(REQUEST).catch((e: unknown) => e);
    expect((e1 as LlmError).errorCode).toBe('rate_limited');
    expect(f429).toHaveBeenCalledTimes(3);
    const f503 = vi.fn(async () => status(503));
    const e2 = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: f503, sleep: noSleep, maxRetries: 1 }).generate(REQUEST).catch((e: unknown) => e);
    expect((e2 as LlmError).errorCode).toBe('unavailable');
    expect(f503).toHaveBeenCalledTimes(2);
  });

  it('succeeds when a retry works', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(status(500)).mockResolvedValueOnce(okBody());
    const res = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).generate(REQUEST);
    expect(res.json).toEqual({ ok: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('maps a network failure (including a refused redirect) to unavailable and a timeout to timeout', async () => {
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const e1 = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: down, sleep: noSleep, maxRetries: 0 }).generate(REQUEST).catch((e: unknown) => e);
    expect((e1 as LlmError).errorCode).toBe('unavailable');
    const slow = vi.fn(async () => {
      throw new DOMException('timed out', 'TimeoutError');
    });
    const e2 = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: slow, sleep: noSleep, maxRetries: 0 }).generate(REQUEST).catch((e: unknown) => e);
    expect((e2 as LlmError).errorCode).toBe('timeout');
  });

  it('maps unusable output to invalid_output: not JSON, a refusal, a cut-off answer, no choices', async () => {
    const bodies = [
      new Response(JSON.stringify({ model: 'm', choices: [{ finish_reason: 'stop', message: { content: 'not json' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } })),
      new Response(JSON.stringify({ model: 'm', choices: [{ finish_reason: 'stop', message: { content: null, refusal: 'no' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } })),
      new Response(JSON.stringify({ model: 'm', choices: [{ finish_reason: 'length', message: { content: '{"ok":' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } })),
      new Response(JSON.stringify({ model: 'm', choices: [] })),
    ];
    for (const body of bodies) {
      const err = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: async () => body }).generate(REQUEST).catch((e: unknown) => e);
      expect((err as LlmError).errorCode).toBe('invalid_output');
    }
  });

  it('never puts the key, the prompt or the response into an error', async () => {
    const err = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: async () => status(500), sleep: noSleep, maxRetries: 0 }).generate(REQUEST).catch((e: unknown) => e);
    const text = `${(err as Error).message} ${(err as Error).stack ?? ''} ${JSON.stringify(err)}`;
    for (const marker of [FAKE_KEY, 'KEYMARKER', 'PROMPTMARKER', 'RESPONSEMARKER']) expect(text).not.toContain(marker);
  });
});

// IR-9 (ADR-R10): a per-task deadline sets the time per attempt and the retries, and a time-out is retried once.
describe('per-task deadline', () => {
  const DEADLINE = { attemptMs: 30_000, retries: 1 };
  const withDeadline: LlmRequest = { ...REQUEST, deadline: DEADLINE };
  /** A fetch that never answers and rejects with the abort reason when its signal fires (like the real one). */
  const hangingFetch = () =>
    vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
        }),
    );

  it('aborts an attempt at 30 s, retries once after the back-off, then fails with timeout (about 60.75 s, inside the 62 s budget)', async () => {
    vi.useFakeTimers();
    try {
      const startedAt = Date.now();
      const fetchFn = hangingFetch();
      const client = new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn });
      const result = client.generate(withDeadline).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(fetchFn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1); // attempt 1 aborted at 30 s
      await vi.advanceTimersByTimeAsync(750); // back-off, then attempt 2 starts
      expect(fetchFn).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(fetchFn).toHaveBeenCalledTimes(2); // never a third
      await vi.advanceTimersByTimeAsync(1);
      const error = await result;
      expect(error).toBeInstanceOf(LlmError);
      expect((error as LlmError).errorCode).toBe('timeout');
      expect(fetchFn).toHaveBeenCalledTimes(2);
      expect(Date.now() - startedAt).toBe(60_750);
    } finally {
      vi.useRealTimers();
    }
  });

  it('succeeds when the retry after a time-out answers', async () => {
    vi.useFakeTimers();
    try {
      const hang = hangingFetch();
      const fetchFn = vi.fn((url: unknown, init?: RequestInit) => (fetchFn.mock.calls.length === 1 ? hang(url, init) : Promise.resolve(okBody())));
      const result = new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn as unknown as typeof fetch }).generate(withDeadline);
      await vi.advanceTimersByTimeAsync(30_750);
      expect((await result).json).toEqual({ ok: true });
      expect(fetchFn).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries a 429 or 5xx at most once with the deadline (the default client allows two retries)', async () => {
    const fetchFn = vi.fn(async () => status(503));
    const err = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).generate(withDeadline).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe('unavailable');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('without a deadline nothing changes: a time-out is not retried', async () => {
    const slow = vi.fn(async () => {
      throw new DOMException('timed out', 'TimeoutError');
    });
    const err = await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: slow, sleep: noSleep }).generate(REQUEST).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe('timeout');
    expect(slow).toHaveBeenCalledTimes(1);
  });
});

describe('per-request model and output cap (ARCH-ai-routing-adds 3.7)', () => {
  const bodyOf = (fetchFn: ReturnType<typeof vi.fn>): { model: string; max_tokens: number } =>
    JSON.parse(String((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as { model: string; max_tokens: number };

  it('sends the default model and the 4096 limit when the request names neither', async () => {
    const fetchFn = vi.fn(async () => okBody());
    await new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, alternateModel: 'alt-model' }).generate(REQUEST);
    expect(bodyOf(fetchFn)).toMatchObject({ model: 'gpt-4o', max_tokens: 4096 });
  });

  it('sends the request-level output cap, never above the client limit', async () => {
    const fetchFn = vi.fn(async () => okBody());
    const client = new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn });
    await client.generate({ ...REQUEST, maxOutputTokens: 600 });
    await client.generate({ ...REQUEST, maxOutputTokens: 99999 });
    expect(JSON.parse(String((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body)).max_tokens).toBe(600);
    expect(JSON.parse(String((fetchFn.mock.calls[1] as unknown as [string, RequestInit])[1].body)).max_tokens).toBe(4096);
  });

  it('sends the request-level model when it is the default or the alternate configured name', async () => {
    const fetchFn = vi.fn(async () => okBody());
    const client = new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, model: 'main-model', alternateModel: 'alt-model' });
    await client.generate({ ...REQUEST, model: 'alt-model' });
    await client.generate({ ...REQUEST, model: 'main-model' });
    expect(JSON.parse(String((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body)).model).toBe('alt-model');
    expect(JSON.parse(String((fetchFn.mock.calls[1] as unknown as [string, RequestInit])[1].body)).model).toBe('main-model');
  });

  it('fails not_configured, with no network call, for a model that is not one of the two configured names', async () => {
    const fetchFn = vi.fn(async () => okBody());
    const client = new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, alternateModel: 'alt-model' });
    for (const model of ['gpt-5', '', 'GPT-4O']) {
      const err = await client.generate({ ...REQUEST, model }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(LlmError);
      expect((err as LlmError).errorCode).toBe('not_configured');
      expect(String((err as Error).message)).not.toContain('gpt-5');
    }
    // no alternate configured: naming one is refused too
    const plain = new OpenAiHipaaClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn });
    expect(((await plain.generate({ ...REQUEST, model: 'alt-model' }).catch((e: unknown) => e)) as LlmError).errorCode).toBe('not_configured');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('reads the alternate model from OPENAI_ALTERNATE_MODEL; unset or blank means none', () => {
    expect(openAiSettingsFromEnv({}).alternateModel).toBeUndefined();
    expect(openAiSettingsFromEnv({ OPENAI_ALTERNATE_MODEL: '  ' }).alternateModel).toBeUndefined();
    expect(openAiSettingsFromEnv({ OPENAI_ALTERNATE_MODEL: ' alt-model ' }).alternateModel).toBe('alt-model');
  });
});
