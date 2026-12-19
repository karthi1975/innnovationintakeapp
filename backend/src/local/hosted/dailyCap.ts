export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// A cap on AI calls per UTC day for the hosted test site (ARCH-hosted-test §9): past `cap` it throws `rate_limited` before any network
// call, and the person sees the existing "busy" message. Counted per `generate` call, in memory; it starts again at zero on a restart.
import { LlmError } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';

export interface DailyCapOptions {
  inner: LlmClient;
  cap: number;
  /** Epoch milliseconds. Injected so tests can move time. */
  now: () => number;
}

export class DailyCapLlmClient implements LlmClient {
  #day = '';
  #count = 0;

  constructor(private readonly options: DailyCapOptions) {}

  async generate(request: LlmRequest): Promise<LlmResponse> {
    const day = new Date(this.options.now()).toISOString().slice(0, 10);
    if (day !== this.#day) {
      this.#day = day;
      this.#count = 0;
    }
    if (this.#count >= this.options.cap) throw new LlmError('rate_limited');
    this.#count += 1;
    return this.options.inner.generate(request);
  }
}
