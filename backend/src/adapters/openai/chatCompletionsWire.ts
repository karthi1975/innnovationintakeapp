// The chat-completions wire code both language-model clients share: the attempt timer, the retries and the reply reading.
// It knows nothing about hosts or keys' origin: its caller gives a full URL and the key, and each client checks its own host first.
// It reads only `choices[0].message.content` and `finish_reason`. The reply's reasoning field is not declared here and is never read.
// It logs nothing and its errors carry codes only: no key, prompt, answer or response text.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LlmResponse } from '@intake/shared/ports/index';

export const BACKOFF_MS = 750;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function codeForStatus(status: number): AiErrorCode {
  if (status === 401 || status === 403) return 'not_configured';
  if (status === 429) return 'rate_limited';
  return 'unavailable';
}

const isTimeout = (e: unknown): boolean => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');

/** A key value is usable when it is not empty and has no space or control character (it must be a header value). */
export function usableKey(value: string | null | undefined): string | null {
  const key = value?.trim() ?? '';
  if (key === '' || [...key].some((ch) => ch <= ' ' || ch === '\u007f')) return null;
  return key;
}

interface ChatCompletion {
  model?: unknown;
  choices?: { finish_reason?: unknown; message?: { content?: unknown } }[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
}

export interface ChatCompletionCall {
  /** The full chat-completions URL. */
  url: string;
  key: string;
  /** The JSON request body, already built. */
  body: string;
  /** Per attempt. */
  attemptMs: number;
  /** Extra attempts after a 429, a 5xx or a network failure. */
  retries: number;
  /** A time-out is retried like a 429 or 5xx (a per-task deadline was given). */
  retryTimeouts: boolean;
  /** The model name used when the reply does not name one. */
  fallbackModel: string;
  fetchFn: typeof fetch | undefined;
  sleep: ((ms: number) => Promise<void>) | undefined;
}

export async function postChatCompletion(call: ChatCompletionCall): Promise<LlmResponse> {
  const sleep = call.sleep ?? defaultSleep;
  const started = Date.now();
  let lastCode: AiErrorCode = 'unavailable';
  for (let attempt = 0; attempt <= call.retries; attempt += 1) {
    if (attempt > 0) await sleep(BACKOFF_MS * 2 ** (attempt - 1));
    // Own timer rather than AbortSignal.timeout: the same abort, and it can be driven by fake timers in a test.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException('The attempt timed out', 'TimeoutError')), call.attemptMs);
    try {
      let response: Response;
      try {
        response = await (call.fetchFn ?? fetch)(call.url, {
          method: 'POST',
          redirect: 'error',
          headers: { authorization: `Bearer ${call.key}`, 'content-type': 'application/json' },
          body: call.body,
          signal: controller.signal,
        });
      } catch (error) {
        lastCode = isTimeout(error) ? 'timeout' : 'unavailable';
        if (lastCode === 'timeout' && !call.retryTimeouts) throw new LlmError('timeout');
        continue; // a network failure is retried like a 5xx
      }
      if (response.status === 429 || response.status >= 500) {
        lastCode = codeForStatus(response.status);
        continue;
      }
      if (!response.ok) throw new LlmError(codeForStatus(response.status));
      try {
        return await parse(response, started, controller.signal, call.fallbackModel);
      } catch (error) {
        if (call.retryTimeouts && error instanceof LlmError && error.errorCode === 'timeout') {
          lastCode = 'timeout';
          continue;
        }
        throw error;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw new LlmError(lastCode);
}

async function parse(response: Response, started: number, signal: AbortSignal, fallbackModel: string): Promise<LlmResponse> {
  let completion: ChatCompletion;
  try {
    completion = (await response.json()) as ChatCompletion;
  } catch {
    throw new LlmError(signal.aborted ? 'timeout' : 'invalid_output');
  }
  const choice = completion.choices?.[0];
  const content = choice?.message?.content;
  if (choice === undefined || typeof content !== 'string' || choice.finish_reason === 'length') throw new LlmError('invalid_output');
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new LlmError('invalid_output');
  }
  const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    json,
    model: typeof completion.model === 'string' ? completion.model : fallbackModel,
    usage: { inputTokens: n(completion.usage?.prompt_tokens), outputTokens: n(completion.usage?.completion_tokens) },
    latencyMs: Date.now() - started,
  };
}
