import { describe, expect, it, vi } from 'vitest';
import type { SecretProvider } from '@intake/shared/ports/index';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { ForbiddenEndpointError } from '../../src/adapters/openai/OpenAiHipaaClient.ts';
import { MAX_INPUT_CHARS, OpenAiEmbeddingClient } from '../../src/adapters/openai/OpenAiEmbeddingClient.ts';

const FAKE_KEY = 'sk-test-KEYMARKER-0000000000000000';
const secrets = (value: string | null): SecretProvider => ({ get: async (name) => (name === 'OPEN_AI_API_KEY' ? value : null) });
const noSleep = async (): Promise<void> => undefined;

const vec = (n = EMBEDDING_DIMENSIONS): number[] => Array.from({ length: n }, (_, i) => (i % 7) / 7);
const ok = (embedding: unknown = vec()): Response =>
  new Response(JSON.stringify({ model: EMBEDDING_MODEL, data: [{ index: 0, embedding }], usage: { prompt_tokens: 9, total_tokens: 9 } }), { status: 200 });
const status = (code: number): Response => new Response(JSON.stringify({ error: { message: 'RESPONSEMARKER' } }), { status: code });
const calls = (f: ReturnType<typeof vi.fn>): [string, RequestInit][] => f.mock.calls as unknown as [string, RequestInit][];

describe('OpenAiEmbeddingClient', () => {
  it('refuses any other base URL before any request', () => {
    const fetchFn = vi.fn(async () => ok());
    for (const url of ['https://api.openai.com/v1', 'http://us.api.openai.com/v1', 'https://us.api.openai.com/v1/', 'https://evil.com/v1', '']) {
      expect(() => new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), baseUrl: url, fetch: fetchFn })).toThrow(ForbiddenEndpointError);
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('posts only to the pinned embeddings URL, with the key, no redirects, one input and no dimensions parameter', async () => {
    const fetchFn = vi.fn(async () => ok());
    const res = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).embed({ texts: ['hello there'] });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = calls(fetchFn)[0]!;
    expect(url).toBe('https://us.api.openai.com/v1/embeddings');
    expect(init.redirect).toBe('error');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['authorization']).toBe(`Bearer ${FAKE_KEY}`);
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body['model']).toBe(EMBEDDING_MODEL);
    expect(body['input']).toBe('hello there');
    expect(body).not.toHaveProperty('dimensions');
    expect(res.vectors).toHaveLength(1);
    expect(res.vectors[0]).toBeInstanceOf(Float32Array);
    expect(res.vectors[0]!.length).toBe(EMBEDDING_DIMENSIONS);
    expect(res.dimensions).toBe(EMBEDDING_DIMENSIONS);
    expect(res.model).toBe(EMBEDDING_MODEL);
    expect(res.usage.inputTokens).toBe(9);
  });

  it('sends one call per text, in order, and cuts long text', async () => {
    const fetchFn = vi.fn(async () => ok());
    const res = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn }).embed({ texts: ['a', 'x'.repeat(MAX_INPUT_CHARS + 50)] });
    expect(res.vectors).toHaveLength(2);
    const inputs = calls(fetchFn).map(([, i]) => (JSON.parse(String(i.body)) as { input: string }).input);
    expect(inputs[0]).toBe('a');
    expect(inputs[1]!.length).toBe(MAX_INPUT_CHARS);
  });

  it('fails not_configured without a network call when there is no usable key', async () => {
    const fetchFn = vi.fn(async () => ok());
    for (const value of [null, '', '   ', 'has a space', 'line\nbreak']) {
      const err = await new OpenAiEmbeddingClient({ secrets: secrets(value), fetch: fetchFn }).embed({ texts: ['t'] }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(LlmError);
      expect((err as LlmError).errorCode).toBe('not_configured');
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'not_configured'],
    [403, 'not_configured'],
    [400, 'unavailable'],
  ])('HTTP %i gives %s without a retry', async (code, expected) => {
    const fetchFn = vi.fn(async () => status(code));
    const err = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).embed({ texts: ['t'] }).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe(expected);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('HTTP 429 is retried twice (3 calls) and then gives rate_limited, with a 750 ms and a 1500 ms back-off', async () => {
    const fetchFn = vi.fn(async () => status(429));
    const sleep = vi.fn(async (ms: number) => void ms);
    const err = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep }).embed({ texts: ['t'] }).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe('rate_limited');
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([750, 1500]);
  });

  it('a 5xx then a good answer succeeds on the retry', async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(status(503)).mockResolvedValueOnce(ok());
    const res = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).embed({ texts: ['t'] });
    expect(res.vectors).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('a network failure gives unavailable after 3 calls', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('fetch failed RESPONSEMARKER');
    });
    const err = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).embed({ texts: ['t'] }).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe('unavailable');
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('an attempt that never answers is aborted after 10 s and gives timeout after 3 attempts', async () => {
    vi.useFakeTimers();
    try {
      const signals: AbortSignal[] = [];
      const fetchFn = vi.fn((_url: unknown, init?: RequestInit) => {
        signals.push(init!.signal!);
        return new Promise<Response>((_, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)));
      });
      const client = new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn as unknown as typeof fetch, sleep: noSleep });
      const result = client.embed({ texts: ['t'] }).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(9_999);
      expect(signals[0]!.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(signals[0]!.aborted).toBe(true);
      await vi.advanceTimersByTimeAsync(30_000);
      const err = await result;
      expect((err as LlmError).errorCode).toBe('timeout');
      expect(fetchFn).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('an abort error from fetch gives timeout', async () => {
    const fetchFn = vi.fn(async () => {
      throw new DOMException('aborted', 'AbortError');
    });
    const err = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).embed({ texts: ['t'] }).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe('timeout');
  });

  it.each([
    ['too few dimensions', vec(EMBEDDING_DIMENSIONS - 1)],
    ['too many dimensions (the -small size is another model)', vec(1536)],
    ['not numbers', Array.from({ length: EMBEDDING_DIMENSIONS }, () => 'x')],
    ['not an array', 'nope'],
    ['null', null],
  ])('a vector that is %s gives invalid_output without a retry', async (_name, embedding) => {
    const fetchFn = vi.fn(async () => ok(embedding));
    const err = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).embed({ texts: ['t'] }).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe('invalid_output');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('a body that is not JSON gives invalid_output', async () => {
    const fetchFn = vi.fn(async () => new Response('<html>', { status: 200 }));
    const err = await new OpenAiEmbeddingClient({ secrets: secrets(FAKE_KEY), fetch: fetchFn, sleep: noSleep }).embed({ texts: ['t'] }).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe('invalid_output');
  });
});
