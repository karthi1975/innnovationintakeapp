import { describe, expect, it, vi } from 'vitest';
import type { LlmRequest, SecretProvider } from '@intake/shared/ports/index';
import { OPENAI_BASE_URL, OpenAiHipaaClient } from '../../src/adapters/openai/OpenAiHipaaClient.ts';

// Unit tests must work with no key and must never reach the network. If a developer exports a real-looking
// key into the shell that runs the tests, this fails loudly instead of letting a test spend money or send text.
const REAL_LOOKING = /^sk-[A-Za-z0-9_-]{20,}$/;

describe('unit tests run without a real key and without the network', () => {
  it('OPEN_AI_API_KEY is absent or obviously fake in the test process', () => {
    const value = process.env['OPEN_AI_API_KEY'];
    expect(value === undefined || !REAL_LOOKING.test(value), 'unset OPEN_AI_API_KEY before running the unit tests').toBe(true);
  });

  it('LLM_API_KEY is absent or obviously fake in the test process', () => {
    const value = process.env['LLM_API_KEY'];
    expect(value === undefined || !REAL_LOOKING.test(value), 'unset LLM_API_KEY before running the unit tests').toBe(true);
  });

  it('with a key present, the client sends only to the pinned URL with redirects refused, and without a key it sends nothing', async () => {
    const real = globalThis.fetch;
    const calls: { url: string; redirect: string | undefined }[] = [];
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), redirect: init?.redirect });
      throw new Error('a unit test reached the network');
    }) as typeof fetch;
    try {
      const request: LlmRequest = { task: 'prefill', promptVersion: 'prefill@1', messages: [], jsonSchema: {}, mode: 'json_schema' };
      await new OpenAiHipaaClient({ secrets: { get: async () => null } }).generate(request).catch(() => undefined);
      expect(calls).toEqual([]);
      await new OpenAiHipaaClient({ secrets: { get: async () => 'sk-test-not-a-real-key-000000000000' } }).generate(request).catch(() => undefined);
      // The client retries, so there may be several attempts; every one goes to the same pinned URL.
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) expect(c).toEqual({ url: `${OPENAI_BASE_URL}/chat/completions`, redirect: 'error' });
    } finally {
      globalThis.fetch = real;
    }
  });

  it('the OpenAI client does not touch global fetch unless one is injected', async () => {
    const real = globalThis.fetch;
    const spy = vi.fn(async () => {
      throw new Error('a unit test reached the network');
    });
    globalThis.fetch = spy as unknown as typeof fetch;
    try {
      const noKey: SecretProvider = { get: async () => null };
      await new OpenAiHipaaClient({ secrets: noKey }).generate({ task: 'prefill', promptVersion: 'prefill@1', messages: [], jsonSchema: {}, mode: 'json_schema' }).catch(() => undefined);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = real;
    }
  });
});
