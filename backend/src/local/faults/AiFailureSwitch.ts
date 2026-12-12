export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The AI failure switch (ARCH-local-mock 2.1): wraps the real client and, for a tester, makes a job fail or wait. A failure value
// throws the `LlmError` of its code before any call to the inner client, so no network is used. It never produces AI content (D-23).
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LocalControls } from '../controls/state.ts';

/** "Slow": waits this long, then makes the real call. */
export const AI_SLOW_MS = 20_000;
/** "Times out": waits this long (past the 90 s polling stop), then fails with `timeout`. */
export const AI_TIMES_OUT_MS = 95_000;

const FAILURE: Readonly<Record<'unavailable' | 'rateLimited' | 'unusableOutput' | 'notConfigured', AiErrorCode>> = {
  unavailable: 'unavailable',
  rateLimited: 'rate_limited',
  unusableOutput: 'invalid_output',
  notConfigured: 'not_configured',
};

export interface AiFailureSwitchOptions {
  inner: LlmClient;
  controls: Pick<LocalControls, 'get'>;
  /** Sleeps for the given milliseconds. Default: a timer. */
  wait?: (ms: number) => Promise<void>;
}

const timer = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class AiFailureSwitch implements LlmClient {
  constructor(private readonly options: AiFailureSwitchOptions) {}

  async generate(request: LlmRequest): Promise<LlmResponse> {
    const wait = this.options.wait ?? timer;
    const value = this.options.controls.get('ai');
    switch (value) {
      case 'normal':
        return this.options.inner.generate(request);
      case 'slow':
        await wait(AI_SLOW_MS);
        return this.options.inner.generate(request);
      case 'timesOut':
        await wait(AI_TIMES_OUT_MS);
        throw new LlmError('timeout');
      default:
        throw new LlmError(FAILURE[value]);
    }
  }
}
