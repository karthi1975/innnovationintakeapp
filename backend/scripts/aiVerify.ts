// npm run ai:verify (ARCH V0): checks the real endpoint with a synthetic prompt and prints a short report.
//
// At most THREE requests, no retries, never any project, patient or personal data:
//   (a) GET  /models/<model>                      is the model available to this key?
//   (b) POST /chat/completions, json_schema strict   does structured output work?
//   (c) POST /chat/completions, json_object          does the fallback work?
// It prints HTTP statuses, availability, which modes worked, token counts and latency. It never prints
// the key, response headers, or response text; an error is reported as its status and `type` only.
import { fileURLToPath } from 'node:url';
import { assertAllowedBaseUrl, DEFAULT_MODEL, KEY_SECRET_NAME, OPENAI_BASE_URL } from '../src/adapters/openai/OpenAiHipaaClient.ts';
import { EnvFileProvider } from '../src/adapters/secrets/envFile.ts';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));
const TIMEOUT_MS = 30_000;
const PROMPT = 'Return a JSON object with a field named ok set to true.';

interface Reported {
  status: number | 'network error' | 'timeout';
  /** `error.type` of an error body, never its message. */
  errorType?: string;
  body?: Record<string, unknown>;
  latencyMs: number;
}

async function call(key: string, method: 'GET' | 'POST', path: string, payload?: unknown): Promise<Reported> {
  const started = Date.now();
  try {
    const response = await fetch(`${OPENAI_BASE_URL}${path}`, {
      method,
      redirect: 'error',
      headers: { authorization: `Bearer ${key}`, ...(payload !== undefined ? { 'content-type': 'application/json' } : {}) },
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let body: Record<string, unknown> | undefined;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      body = undefined;
    }
    const type = (body?.['error'] as { type?: unknown } | undefined)?.type;
    return { status: response.status, ...(typeof type === 'string' ? { errorType: type } : {}), ...(body && response.ok ? { body } : {}), latencyMs: Date.now() - started };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return { status: timedOut ? 'timeout' : 'network error', latencyMs: Date.now() - started };
  }
}

const chat = (model: string, response_format: unknown) => ({
  model,
  messages: [{ role: 'user', content: PROMPT }],
  temperature: 0,
  max_tokens: 30,
  response_format,
});

function judge(r: Reported): { worked: boolean; tokensIn?: number; tokensOut?: number } {
  if (r.status !== 200 || !r.body) return { worked: false };
  const choices = r.body['choices'] as { message?: { content?: unknown } }[] | undefined;
  const usage = r.body['usage'] as { prompt_tokens?: number; completion_tokens?: number } | undefined;
  let worked: boolean;
  try {
    const content = choices?.[0]?.message?.content;
    worked = typeof content === 'string' && (JSON.parse(content) as { ok?: unknown }).ok === true;
  } catch {
    worked = false;
  }
  return { worked, ...(usage?.prompt_tokens !== undefined ? { tokensIn: usage.prompt_tokens } : {}), ...(usage?.completion_tokens !== undefined ? { tokensOut: usage.completion_tokens } : {}) };
}

const show = (r: Reported): string => `HTTP ${r.status}${r.errorType ? ` (error type: ${r.errorType})` : ''}, ${r.latencyMs} ms`;

async function main(): Promise<number> {
  assertAllowedBaseUrl(OPENAI_BASE_URL);
  const model = process.env['OPENAI_MODEL']?.trim() || DEFAULT_MODEL;
  const secrets = new EnvFileProvider(ENV_FILE);
  const key = (await secrets.get(KEY_SECRET_NAME))?.trim() ?? '';
  console.log(`Endpoint: ${OPENAI_BASE_URL}   Model: ${model}`);
  if (key === '' || /\s/.test(key)) {
    console.log(`${KEY_SECRET_NAME} is not set in .env. Run: npm run local:secrets   (no request was sent)`);
    return 1;
  }

  const a = await call(key, 'GET', `/models/${encodeURIComponent(model)}`);
  console.log(`(a) model lookup:        ${show(a)}   model available: ${a.status === 200 ? 'yes' : 'no'}`);
  if (a.status !== 200) {
    console.log('Stopping: the key or the model was refused, so the other checks would fail the same way. Nothing was retried.');
    return 1;
  }

  const b = await call(key, 'POST', '/chat/completions', chat(model, { type: 'json_schema', json_schema: { name: 'verify', strict: true, schema: { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } } } }));
  const jb = judge(b);
  console.log(`(b) json_schema strict:  ${show(b)}   worked: ${jb.worked ? 'yes' : 'no'}   tokens in/out: ${jb.tokensIn ?? '-'}/${jb.tokensOut ?? '-'}`);

  const c = await call(key, 'POST', '/chat/completions', chat(model, { type: 'json_object' }));
  const jc = judge(c);
  console.log(`(c) json_object:         ${show(c)}   worked: ${jc.worked ? 'yes' : 'no'}   tokens in/out: ${jc.tokensIn ?? '-'}/${jc.tokensOut ?? '-'}`);

  const recommended = jb.worked ? 'json_schema' : jc.worked ? 'json_object' : 'none (neither mode worked)';
  console.log(`Recommended OPENAI_RESPONSE_FORMAT: ${recommended}`);
  return jb.worked || jc.worked ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.name : 'Error');
    process.exit(1);
  },
);
