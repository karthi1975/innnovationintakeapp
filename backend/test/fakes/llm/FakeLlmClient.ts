// Test-only language models (ARCH "Ports and adapters"): a scripted one and a failing one.
// Nothing outside backend/test imports this; the local run uses the real endpoint or fails with `not_configured`.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';

export class FakeLlmClient implements LlmClient {
  readonly requests: LlmRequest[] = [];
  /** Resolve this to hold a call open, to test the lock. */
  gate: Promise<void> | undefined;
  constructor(
    private readonly respond: (request: LlmRequest, call: number) => unknown,
    private readonly usage = { inputTokens: 111, outputTokens: 22 },
  ) {}
  async generate(request: LlmRequest): Promise<LlmResponse> {
    this.requests.push(request);
    if (this.gate) await this.gate;
    return { json: this.respond(request, this.requests.length), model: 'fake-model', usage: this.usage, latencyMs: 5 };
  }
}

export class FailingLlmClient implements LlmClient {
  calls = 0;
  constructor(private readonly code: AiErrorCode) {}
  async generate(): Promise<LlmResponse> {
    this.calls += 1;
    throw new LlmError(this.code);
  }
}

/** The text between the narrative markers of a prefill prompt, so a fake can quote the input. */
export function narrativeOf(request: LlmRequest): string {
  const user = request.messages.find((m) => m.role === 'user')?.content ?? '';
  const m = /<narrative>\n([\s\S]*?)\n<\/narrative>/.exec(user);
  return m?.[1] ?? '';
}
