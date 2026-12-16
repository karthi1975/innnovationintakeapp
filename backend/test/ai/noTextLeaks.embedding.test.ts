import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SecretProvider } from '@intake/shared/ports/index';
import { EMBEDDING_DIMENSIONS } from '@intake/shared/ports/index';
import { OpenAiEmbeddingClient } from '../../src/adapters/openai/OpenAiEmbeddingClient.ts';

const KEY_MARKER = 'sk-test-KEYMARKER-9999999999999999';
const INPUT_MARKER = 'INPUTTEXTMARKER';
const RESPONSE_MARKER = 'RESPONSEMARKER';
const MARKERS = [INPUT_MARKER, RESPONSE_MARKER, KEY_MARKER, 'KEYMARKER'];
const secrets: SecretProvider = { get: async () => KEY_MARKER };

afterEach(() => vi.restoreAllMocks());

function capture(): { text: () => string } {
  const out: string[] = [];
  for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, m).mockImplementation((...args: unknown[]) => void out.push(args.map(String).join(' ')));
  }
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    out.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
    out.push(String(chunk));
    return true;
  });
  return { text: () => out.join('\n') };
}

describe('no input text, response text or key in logs or errors (embeddings)', () => {
  it.each([
    ['a 500', async () => new Response(JSON.stringify({ error: { message: `${RESPONSE_MARKER} ${INPUT_MARKER}` } }), { status: 500 })],
    ['a 429', async () => new Response(JSON.stringify({ error: { message: `${RESPONSE_MARKER} ${INPUT_MARKER}` } }), { status: 429 })],
    ['a 401', async () => new Response(`${RESPONSE_MARKER} ${KEY_MARKER}`, { status: 401 })],
    ['a wrong-size vector', async () => new Response(JSON.stringify({ data: [{ embedding: [1, 2] }], note: RESPONSE_MARKER }), { status: 200 })],
    ['a network error', async () => { throw new TypeError(`${INPUT_MARKER} ${KEY_MARKER}`); }],
  ])('%s: the error, stdout and console carry none of the markers', async (_name, fetchFn) => {
    const seen = capture();
    const client = new OpenAiEmbeddingClient({ secrets, fetch: fetchFn as unknown as typeof fetch, sleep: async () => undefined });
    const err = await client.embed({ texts: [`text ${INPUT_MARKER}`] }).catch((e: unknown) => e);
    const shown = JSON.stringify({ name: (err as Error).name, message: (err as Error).message, code: (err as { errorCode?: string }).errorCode, own: Object.getOwnPropertyNames(err) });
    for (const m of MARKERS) {
      expect(shown, `error has ${m}`).not.toContain(m);
      expect(String((err as Error).stack), `stack has ${m}`).not.toContain(m);
      expect(seen.text(), `stdout has ${m}`).not.toContain(m);
    }
  });

  it('a successful call writes nothing at all', async () => {
    const seen = capture();
    const fetchFn = async (): Promise<Response> => new Response(JSON.stringify({ data: [{ embedding: Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.1) }] }), { status: 200 });
    await new OpenAiEmbeddingClient({ secrets, fetch: fetchFn as unknown as typeof fetch }).embed({ texts: [`text ${INPUT_MARKER}`] });
    expect(seen.text()).toBe('');
  });
});
