import { describe, expect, it } from 'vitest';
import { LlmError } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { DailyCapLlmClient } from './dailyCap.ts';

const REQUEST = {} as LlmRequest;
const OK = {} as LlmResponse;

describe('DailyCapLlmClient', () => {
  it('lets cap calls through, then refuses with rate_limited before any inner call', async () => {
    let inner = 0;
    const client: LlmClient = { generate: async () => (inner++, OK) };
    const capped = new DailyCapLlmClient({ inner: client, cap: 3, now: () => Date.parse('2026-12-18T10:00:00Z') });
    for (let i = 0; i < 3; i += 1) await expect(capped.generate(REQUEST)).resolves.toBe(OK);
    const failure = await capped.generate(REQUEST).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(LlmError);
    expect((failure as LlmError).errorCode).toBe('rate_limited');
    expect(inner).toBe(3);
  });

  it('counts a call even when the inner client fails, and starts again each UTC day', async () => {
    let inner = 0;
    let now = Date.parse('2026-12-18T23:59:00Z');
    const client: LlmClient = { generate: async () => (inner++, Promise.reject(new LlmError('unavailable'))) };
    const capped = new DailyCapLlmClient({ inner: client, cap: 1, now: () => now });
    await expect(capped.generate(REQUEST)).rejects.toMatchObject({ errorCode: 'unavailable' });
    await expect(capped.generate(REQUEST)).rejects.toMatchObject({ errorCode: 'rate_limited' });
    expect(inner).toBe(1);
    now = Date.parse('2026-12-19T00:00:01Z');
    await expect(capped.generate(REQUEST)).rejects.toMatchObject({ errorCode: 'unavailable' });
    expect(inner).toBe(2);
  });
});
