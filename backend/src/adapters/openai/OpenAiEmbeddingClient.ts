// The embeddings endpoint on the University of Utah HIPAA OpenAI endpoint (ARCH-ai-assistance §2.0.2, §2.0.4, ADR-A2).
//
// - Plain `fetch`, posting to `${OPENAI_BASE_URL}/embeddings` only. The base URL must be exactly the pinned one, or the constructor throws.
// - `redirect: 'error'`. One input per call. No `dimensions` parameter. Text is cut at MAX_INPUT_CHARS.
// - 10 s per attempt, 2 retries, 750 ms back-off (a time-out is retried like a 429 or 5xx).
// - It logs nothing and its errors carry codes only: no key, input text or response text.
import { LlmError, type AiErrorCode } from '@intake/shared/ports/errors';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, type EmbeddingClient, type EmbeddingRequest, type EmbeddingResponse, type SecretProvider } from '@intake/shared/ports/index';
import { BACKOFF_MS, KEY_SECRET_NAME, OPENAI_BASE_URL, assertAllowedBaseUrl } from './OpenAiHipaaClient.ts';

export const EMBEDDING_ATTEMPT_MS = 10_000;
export const EMBEDDING_RETRIES = 2;
/** Text is cut here before sending (the per-input token limit is not verified on this endpoint). */
export const MAX_INPUT_CHARS = 20_000;

export interface OpenAiEmbeddingClientOptions {
  secrets: SecretProvider;
  baseUrl?: string;
  /** Per attempt. */
  timeoutMs?: number;
  maxRetries?: number;
  /** Injected in tests; the default is the global `fetch`. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /**
   * For the evaluation script only (IR-A11/A12: -small against -large). The app never sets these: it uses EMBEDDING_MODEL and
   * EMBEDDING_DIMENSIONS. `dimensions` is the size the response must have; it is not sent to the endpoint.
   */
  model?: string;
  dimensions?: number;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const isTimeout = (e: unknown): boolean => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');

function codeForStatus(status: number): AiErrorCode {
  if (status === 401 || status === 403) return 'not_configured';
  if (status === 429) return 'rate_limited';
  return 'unavailable';
}

interface EmbeddingsBody {
  model?: unknown;
  data?: { embedding?: unknown }[];
  usage?: { prompt_tokens?: unknown; total_tokens?: unknown };
}

export class OpenAiEmbeddingClient implements EmbeddingClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchFn: typeof fetch | undefined;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly secrets: SecretProvider;
  private readonly model: string;
  private readonly dimensions: number;

  constructor(options: OpenAiEmbeddingClientOptions) {
    const baseUrl = options.baseUrl ?? OPENAI_BASE_URL;
    assertAllowedBaseUrl(baseUrl);
    this.baseUrl = baseUrl;
    this.secrets = options.secrets;
    this.timeoutMs = options.timeoutMs ?? EMBEDDING_ATTEMPT_MS;
    this.maxRetries = options.maxRetries ?? EMBEDDING_RETRIES;
    this.fetchFn = options.fetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.model = options.model ?? EMBEDDING_MODEL;
    this.dimensions = options.dimensions ?? EMBEDDING_DIMENSIONS;
    if (this.model.trim() === '' || !Number.isInteger(this.dimensions) || this.dimensions <= 0) throw new Error('Invalid embedding model options.');
  }

  async embed(request: EmbeddingRequest): Promise<EmbeddingResponse> {
    const key = (await this.secrets.get(KEY_SECRET_NAME))?.trim() ?? '';
    if (key === '' || [...key].some((ch) => ch <= ' ' || ch === '\u007f')) throw new LlmError('not_configured');

    const started = Date.now();
    const vectors: Float32Array[] = [];
    let inputTokens = 0;
    let model: string = this.model;
    for (const text of request.texts) {
      const one = await this.embedOne(key, text.slice(0, MAX_INPUT_CHARS));
      vectors.push(one.vector);
      inputTokens += one.tokens;
      model = one.model;
    }
    return { vectors, model, dimensions: this.dimensions, usage: { inputTokens }, latencyMs: Date.now() - started };
  }

  private async embedOne(key: string, text: string): Promise<{ vector: Float32Array; tokens: number; model: string }> {
    const body = JSON.stringify({ model: this.model, input: text, encoding_format: 'float' });
    let lastCode: AiErrorCode = 'unavailable';
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      if (attempt > 0) await this.sleep(BACKOFF_MS * 2 ** (attempt - 1));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new DOMException('The attempt timed out', 'TimeoutError')), this.timeoutMs);
      try {
        let response: Response;
        try {
          response = await (this.fetchFn ?? fetch)(`${this.baseUrl}/embeddings`, {
            method: 'POST',
            redirect: 'error',
            headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
            body,
            signal: controller.signal,
          });
        } catch (error) {
          lastCode = isTimeout(error) ? 'timeout' : 'unavailable';
          continue;
        }
        if (response.status === 429 || response.status >= 500) {
          lastCode = codeForStatus(response.status);
          continue;
        }
        if (!response.ok) throw new LlmError(codeForStatus(response.status));
        let parsed: EmbeddingsBody;
        try {
          parsed = (await response.json()) as EmbeddingsBody;
        } catch {
          if (controller.signal.aborted) {
            lastCode = 'timeout';
            continue;
          }
          throw new LlmError('invalid_output');
        }
        return this.validate(parsed);
      } finally {
        clearTimeout(timer);
      }
    }
    throw new LlmError(lastCode);
  }

  private validate(body: EmbeddingsBody): { vector: Float32Array; tokens: number; model: string } {
    const embedding = body.data?.length === 1 ? body.data[0]?.embedding : undefined;
    if (!Array.isArray(embedding) || embedding.length !== this.dimensions || !embedding.every((v) => typeof v === 'number' && Number.isFinite(v))) {
      throw new LlmError('invalid_output');
    }
    const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    return {
      vector: Float32Array.from(embedding as number[]),
      tokens: n(body.usage?.prompt_tokens ?? body.usage?.total_tokens),
      model: typeof body.model === 'string' ? body.model : this.model,
    };
  }
}
