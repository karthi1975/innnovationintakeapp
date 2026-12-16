// The language model over the University of Utah HIPAA OpenAI endpoint (ARCH "OpenAI adapter", ADR-8).
//
// - Plain `fetch`, no SDK: an SDK would honour an OPENAI_BASE_URL override.
// - The base URL must be exactly the pinned one, or the constructor throws (fail closed). No fallback provider.
// - `redirect: 'error'`: a redirect to another host is a failure, never followed.
// - It logs nothing and its errors carry codes only: no key, prompt, answer or response text.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse, SecretProvider } from '@intake/shared/ports/index';

/** The only endpoint the University BAA covers. */
export const OPENAI_BASE_URL = 'https://us.api.openai.com/v1';
export const DEFAULT_MODEL = 'gpt-4o';
export const KEY_SECRET_NAME = 'OPEN_AI_API_KEY';
export type ResponseFormat = 'json_schema' | 'json_object';

export class ForbiddenEndpointError extends Error {
  constructor() {
    super(`The AI base URL must be exactly ${OPENAI_BASE_URL}. Nothing else is allowed.`);
    this.name = 'ForbiddenEndpointError';
  }
}

/** Throws unless `url` is, character for character, the pinned base URL. The message never echoes `url`. */
export function assertAllowedBaseUrl(url: string): void {
  if (url !== OPENAI_BASE_URL) throw new ForbiddenEndpointError();
}

export interface OpenAiSettings {
  baseUrl: string;
  model: string;
  /** A second configured model (OPENAI_ALTERNATE_MODEL), the `alternate` model setting of a task. Absent = none configured. */
  alternateModel?: string;
  /** Chosen by configuration after the endpoint check (V0); never switched at run time. */
  responseFormat: ResponseFormat;
}

/** Defaults when OPENAI_RESPONSE_FORMAT is unset. Set from the V0 result (docs/architecture/V0-openai-endpoint.md). */
export const DEFAULT_RESPONSE_FORMAT: ResponseFormat = 'json_schema';

export function openAiSettingsFromEnv(env: Readonly<Record<string, string | undefined>>): OpenAiSettings {
  const baseUrl = env['OPENAI_BASE_URL'] ?? OPENAI_BASE_URL;
  assertAllowedBaseUrl(baseUrl);
  const format = env['OPENAI_RESPONSE_FORMAT'] ?? DEFAULT_RESPONSE_FORMAT;
  if (format !== 'json_schema' && format !== 'json_object') throw new Error('OPENAI_RESPONSE_FORMAT must be "json_schema" or "json_object".');
  const model = env['OPENAI_MODEL'];
  const alternate = env['OPENAI_ALTERNATE_MODEL']?.trim();
  return {
    baseUrl,
    model: model !== undefined && model.trim() !== '' ? model.trim() : DEFAULT_MODEL,
    ...(alternate !== undefined && alternate !== '' ? { alternateModel: alternate } : {}),
    responseFormat: format,
  };
}

export interface OpenAiClientOptions {
  secrets: SecretProvider;
  baseUrl?: string;
  model?: string;
  /** The second model a request may name (`LlmRequest.model`). Absent = none. */
  alternateModel?: string;
  /** Per attempt. */
  timeoutMs?: number;
  /** Extra attempts after a 429 or 5xx. */
  maxRetries?: number;
  /** Injected in tests; the default is the global `fetch`. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_RETRIES = 2;
export const BACKOFF_MS = 750;
const MAX_OUTPUT_TOKENS = 4096;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function codeForStatus(status: number): AiErrorCode {
  if (status === 401 || status === 403) return 'not_configured';
  if (status === 429) return 'rate_limited';
  return 'unavailable';
}

const isTimeout = (e: unknown): boolean => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');

interface ChatCompletion {
  model?: unknown;
  choices?: { finish_reason?: unknown; message?: { content?: unknown } }[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
}

export class OpenAiHipaaClient implements LlmClient {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly alternateModel: string | undefined;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchFn: typeof fetch | undefined;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly secrets: SecretProvider;

  constructor(options: OpenAiClientOptions) {
    const baseUrl = options.baseUrl ?? OPENAI_BASE_URL;
    assertAllowedBaseUrl(baseUrl);
    this.baseUrl = baseUrl;
    this.secrets = options.secrets;
    this.model = options.model ?? DEFAULT_MODEL;
    this.alternateModel = options.alternateModel;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_RETRIES;
    this.fetchFn = options.fetch;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async generate(request: LlmRequest): Promise<LlmResponse> {
    const key = (await this.secrets.get(KEY_SECRET_NAME))?.trim() ?? '';
    // An empty value, or one that could not be a header value, is the same as no key.
    if (key === '' || [...key].some((ch) => ch <= ' ' || ch === '\u007f')) throw new LlmError('not_configured');

    // A request may name a model only if it is one of the two configured names (ARCH-ai-routing-adds 3.7); anything else is refused
    // before any network call, and the error carries a code only.
    if (request.model !== undefined && request.model !== this.model && request.model !== this.alternateModel) throw new LlmError('not_configured');
    const model = request.model ?? this.model;
    const maxTokens = request.maxOutputTokens !== undefined ? Math.max(1, Math.min(Math.floor(request.maxOutputTokens), MAX_OUTPUT_TOKENS)) : MAX_OUTPUT_TOKENS;

    const body = JSON.stringify({
      model,
      messages: request.messages,
      temperature: 0,
      max_tokens: maxTokens,
      response_format:
        request.mode === 'json_schema'
          ? { type: 'json_schema', json_schema: { name: `${request.task}_result`, strict: true, schema: request.jsonSchema } }
          : { type: 'json_object' },
    });

    const started = Date.now();
    // A per-task deadline (ADR-R10) sets the time per attempt and the retries, and a time-out is then retried like a 429 or 5xx.
    const attemptMs = request.deadline?.attemptMs ?? this.timeoutMs;
    const retries = request.deadline?.retries ?? this.maxRetries;
    const retryTimeouts = request.deadline !== undefined;
    let lastCode: AiErrorCode = 'unavailable';
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (attempt > 0) await this.sleep(BACKOFF_MS * 2 ** (attempt - 1));
      // Own timer rather than AbortSignal.timeout: the same abort, and it can be driven by fake timers in a test.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new DOMException('The attempt timed out', 'TimeoutError')), attemptMs);
      try {
        let response: Response;
        try {
          response = await (this.fetchFn ?? fetch)(`${this.baseUrl}/chat/completions`, {
            method: 'POST',
            redirect: 'error',
            headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
            body,
            signal: controller.signal,
          });
        } catch (error) {
          lastCode = isTimeout(error) ? 'timeout' : 'unavailable';
          if (lastCode === 'timeout' && !retryTimeouts) throw new LlmError('timeout');
          continue; // a network failure is retried like a 5xx
        }
        if (response.status === 429 || response.status >= 500) {
          lastCode = codeForStatus(response.status);
          continue;
        }
        if (!response.ok) throw new LlmError(codeForStatus(response.status));
        try {
          return await this.parse(response, started, controller.signal);
        } catch (error) {
          if (retryTimeouts && error instanceof LlmError && error.errorCode === 'timeout') {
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

  private async parse(response: Response, started: number, signal: AbortSignal): Promise<LlmResponse> {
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
      model: typeof completion.model === 'string' ? completion.model : this.model,
      usage: { inputTokens: n(completion.usage?.prompt_tokens), outputTokens: n(completion.usage?.completion_tokens) },
      latencyMs: Date.now() - started,
    };
  }
}
