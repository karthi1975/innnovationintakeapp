export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The embedding failure switch (ARCH-ai-assistance §2.9, pattern of AiFailureSwitch): wraps the real embedding client and, for a tester,
// makes an index job's embedding fail or wait. It reads the existing `ai` control, so one switch covers both AI calls. A failure value
// throws the `LlmError` of its code before any call to the inner client, so no network is used. It never produces vectors (D-23).
import type { EmbeddingClient, EmbeddingRequest, EmbeddingResponse } from '@intake/shared/ports/index';
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LocalControls } from '../controls/state.ts';
import { AI_SLOW_MS, AI_TIMES_OUT_MS } from './AiFailureSwitch.ts';

const FAILURE: Readonly<Record<'unavailable' | 'rateLimited' | 'unusableOutput' | 'notConfigured', AiErrorCode>> = {
  unavailable: 'unavailable',
  rateLimited: 'rate_limited',
  unusableOutput: 'invalid_output',
  notConfigured: 'not_configured',
};

export interface EmbeddingFailureSwitchOptions {
  inner: EmbeddingClient;
  controls: Pick<LocalControls, 'get'>;
  wait?: (ms: number) => Promise<void>;
}

const timer = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export class EmbeddingFailureSwitch implements EmbeddingClient {
  constructor(private readonly options: EmbeddingFailureSwitchOptions) {}

  async embed(request: EmbeddingRequest): Promise<EmbeddingResponse> {
    const wait = this.options.wait ?? timer;
    const value = this.options.controls.get('ai');
    switch (value) {
      case 'normal':
        return this.options.inner.embed(request);
      case 'slow':
        await wait(AI_SLOW_MS);
        return this.options.inner.embed(request);
      case 'timesOut':
        await wait(AI_TIMES_OUT_MS);
        throw new LlmError('timeout');
      default:
        throw new LlmError(FAILURE[value]);
    }
  }
}
