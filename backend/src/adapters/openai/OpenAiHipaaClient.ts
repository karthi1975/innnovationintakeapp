// The language model over the University of Utah HIPAA OpenAI endpoint (ARCH "OpenAI adapter", ADR-8).
//
// - Plain `fetch`, no SDK: an SDK would honour an OPENAI_BASE_URL override.
// - The base URL must be exactly the pinned one, or the constructor throws (fail closed). No fallback provider.
// - `redirect: 'error'`: a redirect to another host is a failure, never followed.
// - It logs nothing and its errors carry codes only: no key, prompt, answer or response text.
import { LlmError } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse, SecretProvider } from '@intake/shared/ports/index';
import { BACKOFF_MS, postChatCompletion, usableKey } from './chatCompletionsWire.ts';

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
export { BACKOFF_MS };
const MAX_OUTPUT_TOKENS = 4096;

export class OpenAiHipaaClient implements LlmClient {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly alternateModel: string | undefined;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchFn: typeof fetch | undefined;
  private readonly sleep: ((ms: number) => Promise<void>) | undefined;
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
    this.sleep = options.sleep;
  }

  async generate(request: LlmRequest): Promise<LlmResponse> {
    // An empty value, or one that could not be a header value, is the same as no key.
    const key = usableKey(await this.secrets.get(KEY_SECRET_NAME));
    if (key === null) throw new LlmError('not_configured');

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

    // A per-task deadline (ADR-R10) sets the time per attempt and the retries, and a time-out is then retried like a 429 or 5xx.
    return postChatCompletion({
      url: `${this.baseUrl}/chat/completions`,
      key,
      body,
      attemptMs: request.deadline?.attemptMs ?? this.timeoutMs,
      retries: request.deadline?.retries ?? this.maxRetries,
      retryTimeouts: request.deadline !== undefined,
      fallbackModel: this.model,
      fetchFn: this.fetchFn,
      sleep: this.sleep,
    });
  }
}
