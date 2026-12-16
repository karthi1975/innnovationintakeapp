import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmbeddingClient, EmbeddingResponse } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { createLocalControls } from '../controls/state.ts';
import { AI_SLOW_MS, AI_TIMES_OUT_MS } from './AiFailureSwitch.ts';
import { EmbeddingFailureSwitch } from './EmbeddingFailureSwitch.ts';

const request = { texts: ['t'] };
const response: EmbeddingResponse = { vectors: [], model: 'm', dimensions: 1536, usage: { inputTokens: 1 }, latencyMs: 1 };

function guard(): { inner: EmbeddingClient; calls: () => number } {
  const embed = vi.fn(async () => response);
  return { inner: { embed }, calls: () => embed.mock.calls.length };
}

afterEach(() => vi.useRealTimers());

describe('EmbeddingFailureSwitch', () => {
  it('normal passes the call to the inner client', async () => {
    const { inner, calls } = guard();
    expect(await new EmbeddingFailureSwitch({ inner, controls: createLocalControls() }).embed(request)).toBe(response);
    expect(calls()).toBe(1);
  });

  it.each([
    ['unavailable', 'unavailable'],
    ['rateLimited', 'rate_limited'],
    ['unusableOutput', 'invalid_output'],
    ['notConfigured', 'not_configured'],
  ] as const)('%s throws LlmError %s and never reaches the inner client', async (value, code) => {
    const { inner, calls } = guard();
    const controls = createLocalControls();
    controls.set('ai', value);
    const sw = new EmbeddingFailureSwitch({ inner, controls });
    await expect(sw.embed(request)).rejects.toMatchObject({ name: 'LlmError', errorCode: code });
    await expect(sw.embed(request)).rejects.toBeInstanceOf(LlmError);
    expect(calls()).toBe(0);
  });

  it('reads the switch at each call', async () => {
    const { inner, calls } = guard();
    const controls = createLocalControls();
    const sw = new EmbeddingFailureSwitch({ inner, controls });
    controls.set('ai', 'unavailable');
    await expect(sw.embed(request)).rejects.toBeInstanceOf(LlmError);
    controls.reset();
    await sw.embed(request);
    expect(calls()).toBe(1);
  });

  it('slow waits, then makes the real call', async () => {
    const { inner, calls } = guard();
    const controls = createLocalControls();
    controls.set('ai', 'slow');
    const wait = vi.fn(async () => undefined);
    await new EmbeddingFailureSwitch({ inner, controls, wait }).embed(request);
    expect(wait).toHaveBeenCalledWith(AI_SLOW_MS);
    expect(calls()).toBe(1);
  });

  it('timesOut waits, then fails with timeout without calling the inner client', async () => {
    const { inner, calls } = guard();
    const controls = createLocalControls();
    controls.set('ai', 'timesOut');
    const wait = vi.fn(async () => undefined);
    await expect(new EmbeddingFailureSwitch({ inner, controls, wait }).embed(request)).rejects.toMatchObject({ errorCode: 'timeout' });
    expect(wait).toHaveBeenCalledWith(AI_TIMES_OUT_MS);
    expect(calls()).toBe(0);
  });
});
