// The additive `model` and `dimensions` options of OpenAiEmbeddingClient (for the E-SIM script only). No network: fetch is stubbed.
import { describe, expect, it, vi } from 'vitest';
import type { SecretProvider } from '@intake/shared/ports/index';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { ForbiddenEndpointError } from '../../src/adapters/openai/OpenAiHipaaClient.ts';
import { OpenAiEmbeddingClient } from '../../src/adapters/openai/OpenAiEmbeddingClient.ts';

const secrets: SecretProvider = { get: async (name) => (name === 'OPEN_AI_API_KEY' ? 'sk-test-KEYMARKER-0000000000000000' : null) };
const reply = (n: number, model: string): Response =>
  new Response(JSON.stringify({ model, data: [{ index: 0, embedding: Array.from({ length: n }, (_, i) => (i % 5) / 5) }], usage: { prompt_tokens: 4 } }), { status: 200 });

describe('OpenAiEmbeddingClient model option', () => {
  it('sends the chosen model (here -small, as the evaluation does), accepts its size and reports it; still no dimensions parameter', async () => {
    const fetchFn = vi.fn(async () => reply(1536, 'text-embedding-3-small'));
    const res = await new OpenAiEmbeddingClient({ secrets, fetch: fetchFn, model: 'text-embedding-3-small', dimensions: 1536 }).embed({ texts: ['a'] });
    const body = JSON.parse(String((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>;
    expect(body['model']).toBe('text-embedding-3-small');
    expect(body).not.toHaveProperty('dimensions');
    expect(res.vectors[0]!.length).toBe(1536);
    expect(res.dimensions).toBe(1536);
    expect(res.model).toBe('text-embedding-3-small');
  });

  it('the defaults are -large, 3072; a vector of another size (the -small size) is invalid_output', async () => {
    const fetchFn = vi.fn(async () => reply(1536, 'text-embedding-3-small'));
    const err = await new OpenAiEmbeddingClient({ secrets, fetch: fetchFn }).embed({ texts: ['a'] }).catch((e: unknown) => e);
    expect((err as LlmError).errorCode).toBe('invalid_output');
    const ok = await new OpenAiEmbeddingClient({ secrets, fetch: async () => reply(EMBEDDING_DIMENSIONS, EMBEDDING_MODEL) }).embed({ texts: ['a'] });
    expect(ok.model).toBe('text-embedding-3-large');
    expect(EMBEDDING_DIMENSIONS).toBe(3072);
    expect(ok.dimensions).toBe(EMBEDDING_DIMENSIONS);
  });

  it('rejects an empty model or a bad size, and the pinned base URL still applies', () => {
    expect(() => new OpenAiEmbeddingClient({ secrets, model: ' ' })).toThrow();
    expect(() => new OpenAiEmbeddingClient({ secrets, dimensions: 0 })).toThrow();
    expect(() => new OpenAiEmbeddingClient({ secrets, baseUrl: 'https://api.openai.com/v1', model: 'text-embedding-3-large', dimensions: 3072 })).toThrow(ForbiddenEndpointError);
  });
});
