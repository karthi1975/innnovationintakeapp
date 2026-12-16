// The command behind `npm run ai:eval-similar`: refusals and metrics-only output, with the fake embedding client. No network.
import { describe, expect, it, vi } from 'vitest';
import type { EmbeddingClient, SecretProvider } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { OPENAI_BASE_URL } from '../../../adapters/openai/OpenAiHipaaClient.ts';
import { FakeEmbeddingClient } from '../../../../test/fakes/llm/FakeEmbeddingClient.ts';
import { REQUESTS } from './cases.ts';
import { EVAL_MODELS, REAL_ENDPOINT_FLAG, REAL_FLAG, runSimilarCli } from './cli.ts';

const KEY = 'sk-test-KEYMARKER-0000000000000000';
const secrets = (v: string | null): SecretProvider => ({ get: async (n) => (n === 'OPEN_AI_API_KEY' ? v : null) });

const run = async (argv: string[], opts: { env?: Record<string, string>; key?: string | null; client?: (dims: number) => EmbeddingClient } = {}) => {
  const lines: string[] = [];
  const made: string[] = [];
  const makeClient = vi.fn((spec: { model: string; dimensions: number }) => {
    made.push(spec.model);
    return opts.client ? opts.client(spec.dimensions) : new FakeEmbeddingClient(spec.dimensions);
  });
  const code = await runSimilarCli({
    argv, env: opts.env ?? {}, secrets: secrets(opts.key === undefined ? KEY : opts.key), makeClient, print: (l) => lines.push(l),
  });
  return { code, lines, text: lines.join('\n'), makeClient, made };
};

describe('ai:eval-similar', () => {
  it('without --real it runs the words layer only: no client is built, nothing is embedded, and it reports tau_words and held-out metrics', async () => {
    const r = await run([]);
    expect(r.makeClient).not.toHaveBeenCalled();
    expect(r.code).toBe(0);
    expect(r.text).toContain('tau_words tuned on the tuning half only: 0.480');
    expect(r.text).toContain('Words only, held-out half');
    expect(r.text).toContain('words layer passes');
  });

  it('--real without --real-endpoint-yes refuses (exit 2) before anything is built or sent', async () => {
    const r = await run([REAL_FLAG]);
    expect(r.code).toBe(2);
    expect(r.makeClient).not.toHaveBeenCalled();
    expect(r.text).toContain('Refused');
    expect(r.text).toContain('Nothing was sent');
  });

  it('refuses a wrong base URL, however close', async () => {
    for (const url of ['https://api.openai.com/v1', 'https://us.api.openai.com/v1/', 'http://us.api.openai.com/v1', 'https://evil.example/v1', '']) {
      const r = await run([REAL_FLAG, REAL_ENDPOINT_FLAG], { env: { OPENAI_BASE_URL: url } });
      expect(r.code, url).toBe(2);
      expect(r.makeClient).not.toHaveBeenCalled();
      expect(r.text).not.toContain(url === '' ? '\u0000' : url);
    }
  });

  it('refuses without a key', async () => {
    for (const key of [null, '', '   ']) {
      const r = await run([REAL_FLAG, REAL_ENDPOINT_FLAG], { key });
      expect(r.code).toBe(2);
      expect(r.makeClient).not.toHaveBeenCalled();
      expect(r.text).toContain('OPEN_AI_API_KEY is not set');
    }
  });

  it('with the flag, the pinned URL and a key it builds a client for each model, in order, with the right size', async () => {
    const r = await run([REAL_FLAG, REAL_ENDPOINT_FLAG], { env: { OPENAI_BASE_URL: OPENAI_BASE_URL } });
    expect(r.made).toEqual(['text-embedding-3-small', 'text-embedding-3-large']);
    expect(EVAL_MODELS.map((m) => m.dimensions)).toEqual([1536, 3072]);
    expect(r.text).toContain('Model text-embedding-3-small (1536 dimensions)');
    expect(r.text).toContain('Model text-embedding-3-large (3072 dimensions)');
    expect(r.text).toContain('tau_meaning tuned on the tuning half only');
    expect(r.text).toContain('Model chosen by the rule');
    expect(r.text).toContain('Suggested tau_meaning');
  });

  it('prints metrics only: no request text, no key; each model embeds the 40 requests once', async () => {
    const clients: FakeEmbeddingClient[] = [];
    const r = await run([REAL_FLAG, REAL_ENDPOINT_FLAG], { client: (d) => { const c = new FakeEmbeddingClient(d); clients.push(c); return c; } });
    expect(clients).toHaveLength(2);
    for (const c of clients) {
      expect(c.requests).toHaveLength(1);
      expect(c.requests[0]!.texts).toHaveLength(REQUESTS.length);
    }
    expect(r.text).not.toContain(KEY);
    expect(r.text).not.toContain('KEYMARKER');
    for (const q of REQUESTS) for (const a of Object.values(q.answers)) {
      expect(r.text).not.toContain(a);
      for (const frag of a.split(/[.,]/).filter((s) => s.trim().length > 12)) expect(r.text).not.toContain(frag.trim());
    }
    expect(r.text).not.toMatch(/\d\.\d{6,}/); // no raw vector components
    expect(r.lines.every((l) => l.length < 400)).toBe(true);
  });

  it('a failing embedding call prints a code only and the run ends with "neither" (exit 1)', async () => {
    const failing: EmbeddingClient = { embed: async () => { throw new LlmError('rate_limited'); } };
    const r = await run([REAL_FLAG, REAL_ENDPOINT_FLAG], { client: () => failing });
    expect(r.text).toContain('The embedding call failed (rate_limited)');
    expect(r.text).toContain('neither passes');
    expect(r.code).toBe(1);
  });

  it('a wrong-sized vector is rejected as invalid output, not scored', async () => {
    const r = await run([REAL_FLAG, REAL_ENDPOINT_FLAG], { client: () => new FakeEmbeddingClient(8) });
    expect(r.text).toContain('(invalid_output)');
    expect(r.code).toBe(1);
  });
});
