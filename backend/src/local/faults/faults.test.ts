import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { createLocalControls } from '../controls/state.ts';
import { AiFailureSwitch, AI_SLOW_MS, AI_TIMES_OUT_MS } from './AiFailureSwitch.ts';
import { switchedCapabilities } from './capabilities.ts';
import { SCAN_SLOW_MS, switchedVirusCheck } from './virusCheckSwitches.ts';

const request = { task: 'prefill', promptVersion: 'prefill@1', messages: [], jsonSchema: {}, mode: 'json_object' } as unknown as LlmRequest;
const response: LlmResponse = { json: { ok: true }, model: 'm', usage: { inputTokens: 1, outputTokens: 1 }, latencyMs: 1 };

function guard(): { inner: LlmClient; calls: () => number } {
  const generate = vi.fn(async () => response);
  return { inner: { generate }, calls: () => generate.mock.calls.length };
}

afterEach(() => vi.useRealTimers());

describe('AiFailureSwitch', () => {
  it('normal passes the call to the inner client', async () => {
    const { inner, calls } = guard();
    const ai = new AiFailureSwitch({ inner, controls: createLocalControls() });
    expect(await ai.generate(request)).toBe(response);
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
    const ai = new AiFailureSwitch({ inner, controls });
    await expect(ai.generate(request)).rejects.toMatchObject({ name: 'LlmError', errorCode: code });
    await expect(ai.generate(request)).rejects.toBeInstanceOf(LlmError);
    expect(calls()).toBe(0);
  });

  it('reads the switch at each call', async () => {
    const { inner, calls } = guard();
    const controls = createLocalControls();
    const ai = new AiFailureSwitch({ inner, controls });
    controls.set('ai', 'unavailable');
    await expect(ai.generate(request)).rejects.toBeInstanceOf(LlmError);
    controls.reset();
    await ai.generate(request);
    expect(calls()).toBe(1);
  });

  it('slow waits, then makes the real call', async () => {
    vi.useFakeTimers();
    const { inner, calls } = guard();
    const controls = createLocalControls();
    controls.set('ai', 'slow');
    const pending = new AiFailureSwitch({ inner, controls }).generate(request);
    await vi.advanceTimersByTimeAsync(AI_SLOW_MS - 1);
    expect(calls()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBe(response);
    expect(calls()).toBe(1);
    expect(AI_SLOW_MS).toBe(20_000);
  });

  it('times out gives `timeout` at 95 s and never reaches the inner client', async () => {
    vi.useFakeTimers();
    const { inner, calls } = guard();
    const controls = createLocalControls();
    controls.set('ai', 'timesOut');
    const pending = new AiFailureSwitch({ inner, controls }).generate(request);
    const outcome = pending.then(() => 'resolved', (e: unknown) => (e instanceof LlmError ? e.errorCode : 'other'));
    await vi.advanceTimersByTimeAsync(94_999);
    let settled = false;
    void outcome.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toBe('timeout');
    expect(AI_TIMES_OUT_MS).toBe(95_000);
    expect(calls()).toBe(0);
  });
});

describe('switchedCapabilities', () => {
  it('reads uploads and scoring at each read, and keeps the PHI warning on', () => {
    const controls = createLocalControls();
    const caps = switchedCapabilities(controls);
    expect({ ...caps }).toEqual({ scoringAvailable: true, attachmentsAvailable: true, phiWarning: true });
    controls.set('uploads', 'off');
    controls.set('scoring', 'off');
    expect({ ...caps }).toEqual({ scoringAvailable: false, attachmentsAvailable: false, phiWarning: true });
    controls.reset();
    expect(caps.attachmentsAvailable).toBe(true);
  });
});

describe('switchedCapabilities sponsor directory', () => {
  it('is true only while the sponsor picker says directory, read at each read', () => {
    const controls = createLocalControls();
    const caps = switchedCapabilities(controls);
    expect(caps.sponsorDirectoryForTesting).toBeUndefined();
    controls.set('sponsorPicker', 'directory');
    expect(caps.sponsorDirectoryForTesting).toBe(true);
    controls.set('sponsorPicker', 'approvedList');
    expect(caps.sponsorDirectoryForTesting).toBeUndefined();
  });
});

describe('switchedVirusCheck', () => {
  it('maps the virusCheck values to the sample check fields and the delay', () => {
    const controls = createLocalControls();
    const { switches, delayMs } = switchedVirusCheck(controls);
    expect([switches.blockNext, switches.notAnswering, delayMs()]).toEqual([false, false, 3000]);
    controls.set('virusCheck', 'slow');
    expect([switches.blockNext, switches.notAnswering, delayMs()]).toEqual([false, false, SCAN_SLOW_MS]);
    expect(SCAN_SLOW_MS).toBe(60_000);
    controls.set('virusCheck', 'notAnswering');
    expect([switches.blockNext, switches.notAnswering]).toEqual([false, true]);
    controls.set('virusCheck', 'blockNext');
    expect([switches.blockNext, switches.notAnswering, delayMs()]).toEqual([true, false, 3000]);
  });

  it('the check turning "block next" off puts the switch back to normal', () => {
    const controls = createLocalControls();
    const { switches } = switchedVirusCheck(controls);
    controls.set('virusCheck', 'blockNext');
    switches.blockNext = false;
    expect(controls.get('virusCheck')).toBe('normal');
    // Turning it off when another value is on leaves that value alone.
    controls.set('virusCheck', 'slow');
    switches.blockNext = false;
    expect(controls.get('virusCheck')).toBe('slow');
    switches.blockNext = true;
    expect(controls.get('virusCheck')).toBe('blockNext');
  });
});
