// The language model over an OpenAI-compatible chat-completions service (ARCH-hosted-test §7). Used when `LLM_API_KEY` is set.
//
// - Plain `fetch`, no SDK. Posts to `${LLM_BASE_URL}/v1/chat/completions` with `redirect: 'error'`.
// - The constructor refuses the University host and anything that is not https: the University client is the only one for that host.
// - The model is a reasoning model: its hidden working text counts as output tokens. So `max_tokens` is the task's cap plus an allowance.
//   The reply's reasoning field is never read, kept, returned or logged (the wire module does not even declare it).
// - It logs nothing and its errors carry codes only: no key, prompt, answer or response text.
import { LlmError } from '@intake/shared/ports/errors';
import type { LlmClient, LlmRequest, LlmResponse, SecretProvider } from '@intake/shared/ports/index';
import { postChatCompletion, usableKey } from './chatCompletionsWire.ts';
import type { ResponseFormat } from './OpenAiHipaaClient.ts';

export const COMPATIBLE_KEY_SECRET_NAME = 'LLM_API_KEY';
export const UNIVERSITY_HOST = 'us.api.openai.com';

/** A host as the network sees it: lower case, and without the trailing dot of a fully qualified name (`example.com.` is `example.com`). */
export const normalizedHost = (hostname: string): string => hostname.toLowerCase().replace(/\.+$/, '');
export const DEFAULT_REASONING_ALLOWANCE_TOKENS = 4096;
export const MAX_REASONING_ALLOWANCE_TOKENS = 16_384;
const MAX_TOTAL_OUTPUT_TOKENS = 32_768;
const BASE_OUTPUT_TOKENS = 4096;
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_RETRIES = 2;

/** A setting is missing or wrong. The message names the setting and the rule, never a value. */
export class CompatibleSettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompatibleSettingsError';
  }
}

export interface CompatibleSettings {
  /** `https://host`, no path, no trailing slash. */
  baseUrl: string;
  host: string;
  model: string;
  responseFormat: ResponseFormat;
  reasoningAllowanceTokens: number;
}

/** Checks a base URL for this profile and returns its normalised form and host. Throws `CompatibleSettingsError` (never echoes the value). */
export function checkCompatibleBaseUrl(raw: string): { baseUrl: string; host: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new CompatibleSettingsError('LLM_BASE_URL must be an address such as https://inference.do-ai.run.');
  }
  if (url.protocol !== 'https:') throw new CompatibleSettingsError('LLM_BASE_URL must start with https://.');
  if (url.username !== '' || url.password !== '') throw new CompatibleSettingsError('LLM_BASE_URL must not contain a user name or password.');
  if (url.search !== '' || url.hash !== '') throw new CompatibleSettingsError('LLM_BASE_URL must not contain a query or fragment.');
  if (url.port !== '' && url.port !== '443') throw new CompatibleSettingsError('LLM_BASE_URL must use port 443.');
  if (normalizedHost(url.hostname) === UNIVERSITY_HOST) {
    throw new CompatibleSettingsError('LLM_BASE_URL must not be the University endpoint. To use the University endpoint, remove LLM_API_KEY.');
  }
  const path = url.pathname.replace(/\/$/, '');
  if (/\/v1$/.test(path)) {
    throw new CompatibleSettingsError('LLM_BASE_URL is the service address only, such as https://inference.do-ai.run; the app adds /v1/chat/completions.');
  }
  if (path !== '') throw new CompatibleSettingsError('LLM_BASE_URL is the service address only, with no path.');
  const host = normalizedHost(url.hostname);
  return { baseUrl: `https://${host}`, host };
}

/** Reads and checks the profile's settings. `read` gives a setting by name (the shell first, then `.env`); the key is not read here. */
export function compatibleSettingsFrom(read: (name: string) => string | undefined): CompatibleSettings {
  const provider = read('LLM_PROVIDER')?.trim();
  if (provider !== undefined && provider !== '' && provider !== 'openaiCompatible') {
    throw new CompatibleSettingsError('LLM_PROVIDER must be openaiCompatible, or not set.');
  }
  const rawUrl = read('LLM_BASE_URL')?.trim() ?? '';
  if (rawUrl === '') throw new CompatibleSettingsError('LLM_BASE_URL is not set. With LLM_API_KEY set it must be the service address, such as https://inference.do-ai.run.');
  const { baseUrl, host } = checkCompatibleBaseUrl(rawUrl);
  const model = read('LLM_MODEL')?.trim() ?? '';
  if (model === '') throw new CompatibleSettingsError('LLM_MODEL is not set. With LLM_API_KEY set it must be the model name.');
  if (!/^[A-Za-z0-9._:/-]{1,100}$/.test(model)) throw new CompatibleSettingsError('LLM_MODEL must be 1 to 100 characters: letters, digits and . _ : / -');
  const format = read('LLM_RESPONSE_FORMAT')?.trim() || 'json_schema';
  if (format !== 'json_schema' && format !== 'json_object') throw new CompatibleSettingsError('LLM_RESPONSE_FORMAT must be json_schema or json_object.');
  const allowanceRaw = read('LLM_REASONING_ALLOWANCE_TOKENS')?.trim() ?? '';
  let reasoningAllowanceTokens = DEFAULT_REASONING_ALLOWANCE_TOKENS;
  if (allowanceRaw !== '') {
    const n = /^\d+$/.test(allowanceRaw) ? Number(allowanceRaw) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > MAX_REASONING_ALLOWANCE_TOKENS) {
      throw new CompatibleSettingsError(`LLM_REASONING_ALLOWANCE_TOKENS must be a whole number from 0 to ${MAX_REASONING_ALLOWANCE_TOKENS}.`);
    }
    reasoningAllowanceTokens = n;
  }
  return { baseUrl, host, model, responseFormat: format, reasoningAllowanceTokens };
}

export interface OpenAiCompatibleClientOptions {
  secrets: SecretProvider;
  baseUrl: string;
  model: string;
  /** Output tokens added on top of each request's cap. Default 4096. */
  reasoningAllowanceTokens?: number;
  /** Per attempt. */
  timeoutMs?: number;
  maxRetries?: number;
  /** Injected in tests; the default is the global `fetch`. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class OpenAiCompatibleClient implements LlmClient {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly allowance: number;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchFn: typeof fetch | undefined;
  private readonly sleep: ((ms: number) => Promise<void>) | undefined;
  private readonly secrets: SecretProvider;

  constructor(options: OpenAiCompatibleClientOptions) {
    // Refuses the University host, http and any other odd form; the message never echoes the address.
    this.baseUrl = checkCompatibleBaseUrl(options.baseUrl).baseUrl;
    this.model = options.model;
    this.allowance = options.reasoningAllowanceTokens ?? DEFAULT_REASONING_ALLOWANCE_TOKENS;
    this.secrets = options.secrets;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_RETRIES;
    this.fetchFn = options.fetch;
    this.sleep = options.sleep;
  }

  async generate(request: LlmRequest): Promise<LlmResponse> {
    const key = usableKey(await this.secrets.get(COMPATIBLE_KEY_SECRET_NAME));
    if (key === null) throw new LlmError('not_configured');
    // This profile has one model: a request may name only it (a task set to `alternate` fails here, before any network call).
    if (request.model !== undefined && request.model !== this.model) throw new LlmError('not_configured');
    const base = request.maxOutputTokens !== undefined ? Math.max(1, Math.min(Math.floor(request.maxOutputTokens), BASE_OUTPUT_TOKENS)) : BASE_OUTPUT_TOKENS;
    const body = JSON.stringify({
      model: this.model,
      messages: request.messages,
      temperature: 0,
      max_tokens: Math.min(MAX_TOTAL_OUTPUT_TOKENS, base + this.allowance),
      response_format:
        request.mode === 'json_schema'
          ? { type: 'json_schema', json_schema: { name: `${request.task}_result`, strict: true, schema: request.jsonSchema } }
          : { type: 'json_object' },
    });
    return postChatCompletion({
      url: `${this.baseUrl}/v1/chat/completions`,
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
