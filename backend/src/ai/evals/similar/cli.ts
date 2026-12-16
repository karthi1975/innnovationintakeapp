// The command behind `npm run ai:eval-similar` (ARCH-ai-assistance §6, C3 E-SIM; IR-A11 and IR-A12). Kept apart from the script file so
// the refusals and the output can be tested with the fake embedding client.
//
// Without --real: the words-only run. Deterministic, no AI, no network. Tunes τ_words on the tuning half and reports the held-out half.
// With --real --real-endpoint-yes (PM ONLY): also embeds the 40 made-up requests with text-embedding-3-small and with
// text-embedding-3-large on the University HIPAA endpoint, tunes τ_meaning on the tuning half for each, reports the held-out half for
// each, and applies the §6 model rule. It prints METRICS ONLY: counts, ratios, thresholds, token counts, case ids. It never prints case
// text, a vector or the key, and it writes nothing to any store.
import type { EmbeddingClient, SecretProvider } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { KEY_SECRET_NAME, OPENAI_BASE_URL, assertAllowedBaseUrl } from '../../../adapters/openai/OpenAiHipaaClient.ts';
import { THRESHOLDS } from '../../../retrieval/thresholds.ts';
import { CASES, REQUESTS } from './cases.ts';
import { collect, textOf } from './run.ts';
import {
  MODEL_LARGE, MODEL_SMALL, P3_MIN_RECALL_BOTH, P3_MIN_RECALL_WORDS, P4_MAX_UNRELATED_SHOWN,
  meanCosineByKind, metrics, rules, selectModel, shownFor, tuneMeaning, tuneWords,
  type Gates, type Metrics, type QueryResult, type Recall, type RuleResult, type Tuning,
} from './score.ts';

export const REAL_FLAG = '--real';
export const REAL_ENDPOINT_FLAG = '--real-endpoint-yes';

/** The two models compared in IR-A12, with the size each returns. */
export const EVAL_MODELS: readonly { model: string; dimensions: number }[] = [
  { model: MODEL_SMALL, dimensions: 1536 },
  { model: MODEL_LARGE, dimensions: 3072 },
];

export interface SimilarCliDeps {
  argv: readonly string[];
  env: Readonly<Record<string, string | undefined>>;
  secrets: SecretProvider;
  /** Builds the embedding client for one model. The script gives the University endpoint client; a test gives a fake. */
  makeClient: (model: { model: string; dimensions: number }, baseUrl: string) => EmbeddingClient;
  print: (line: string) => void;
}

const fx = (n: number | null): string => (n === null ? 'none' : n.toFixed(3));
const rec = (r: Recall): string => `${r.found}/${r.queries} (${r.recall.toFixed(2)})`;
const verdict = (ok: boolean): string => (ok ? 'PASS' : 'FAIL');

function metricLines(label: string, m: Metrics, layer: 'words' | 'both'): string[] {
  const r = rules(m, layer);
  const lines = [
    `${label}: shared-word pairs found in the top 5: ${rec(m.duplicateWords)}; paraphrase pairs found: ${rec(m.duplicateParaphrase)}; all duplicate pairs: ${rec(m.duplicates)}.`,
    `${label}: items shown across ${m.unrelated.queries} unrelated queries: ${m.unrelated.shown}; across ${m.related.queries} related queries: ${m.related.shown} (not gated).`,
  ];
  lines.push(
    layer === 'words'
      ? `${label}: P3 words only, recall >= ${P3_MIN_RECALL_WORDS} over shared-word pairs: ${verdict(r.p3)}. P4, at most ${P4_MAX_UNRELATED_SHOWN} unrelated items shown: ${verdict(r.p4)}.`
      : `${label}: P3 words and meaning, recall >= ${P3_MIN_RECALL_BOTH} over all duplicate pairs: ${verdict(r.p3)}. P4, at most ${P4_MAX_UNRELATED_SHOWN} unrelated items shown: ${verdict(r.p4)}.`,
  );
  return lines;
}

const tuningLine = (name: string, t: Tuning): string =>
  `${name} tuned on the tuning half only: ${fx(t.tau)} (every value from ${fx(t.low)} to ${fx(t.high)} satisfies the tuning half; the middle is taken).`;

/** The words-only part of the report. Counts and ratios only. */
export function wordsReport(results: readonly QueryResult[], tauWords: number | null): { lines: string[]; gates: Gates; held: Metrics } {
  const gates: Gates = { tauWords, tauMeaning: null };
  const tuned = tuneWords(results);
  const held = metrics(results, gates, 'heldOut');
  const strict = results.filter((r) => r.case.half === 'heldOut').flatMap((r) => shownFor(r, gates));
  const lines = [
    `Cases: ${CASES.length} (requests: ${REQUESTS.length}); tuning half ${results.filter((r) => r.case.half === 'tuning').length}, held-out half ${results.filter((r) => r.case.half === 'heldOut').length}.`,
    tuningLine('tau_words', tuned),
    `tau_words in use: ${fx(tauWords)}${tauWords === tuned.tau ? ' (equals the tuned value)' : ' (differs from the tuned value)'}.`,
    ...metricLines('Words only, tuning half', metrics(results, gates, 'tuning'), 'words'),
    ...metricLines('Words only, held-out half', held, 'words'),
    `Words only, held-out half: items shown whose two answers share no phrase (only the question labels do): ${strict.filter((c) => c.answerPhrases === false).length} of ${strict.length}.`,
  ];
  return { lines, gates, held };
}

async function embedAll(client: EmbeddingClient, model: { model: string; dimensions: number }): Promise<{ vectors: Map<string, Float32Array>; tokens: number; ms: number }> {
  const res = await client.embed({ texts: REQUESTS.map((r) => textOf(r).text) });
  if (res.vectors.length !== REQUESTS.length || res.vectors.some((v) => v.length !== model.dimensions)) throw new LlmError('invalid_output');
  return { vectors: new Map(REQUESTS.map((r, i) => [r.id, res.vectors[i]!])), tokens: res.usage.inputTokens, ms: res.latencyMs };
}

/**
 * Exit code: 0 the rules hold, 1 they do not or the run could not complete, 2 refused to start.
 * Without --real it never touches the network.
 */
export async function runSimilarCli(deps: SimilarCliDeps): Promise<number> {
  const { print } = deps;
  const real = deps.argv.includes(REAL_FLAG);
  if (real) {
    if (!deps.argv.includes(REAL_ENDPOINT_FLAG)) {
      print(`Refused: ${REAL_FLAG} sends ${REQUESTS.length} made-up requests, once per model (2 models), to the University HIPAA embeddings endpoint. It is a step for the PM alone. Add ${REAL_ENDPOINT_FLAG} to run it. Nothing was sent.`);
      return 2;
    }
    const baseUrl = deps.env['OPENAI_BASE_URL'] ?? OPENAI_BASE_URL;
    try {
      assertAllowedBaseUrl(baseUrl);
    } catch {
      print('Refused: OPENAI_BASE_URL must be unset or exactly the University HIPAA endpoint. Nothing was sent.');
      return 2;
    }
    const key = (await deps.secrets.get(KEY_SECRET_NAME))?.trim() ?? '';
    if (key === '') {
      print(`Refused: ${KEY_SECRET_NAME} is not set. Run: npm run local:secrets. Nothing was sent.`);
      return 2;
    }
  }

  print('Similar-request evaluation (E-SIM). Metrics only: no request text, vector or key is printed. Nothing is written to any store.');
  const wordResults = await collect();
  const tuned = tuneWords(wordResults);
  const tauWords = THRESHOLDS.tauWords ?? tuned.tau;
  const words = wordsReport(wordResults, tauWords);
  for (const line of words.lines) print(line);
  const wordsOk = rules(words.held, 'words');
  if (!real) {
    print(`Result: words layer ${wordsOk.p3 && wordsOk.p4 ? 'passes' : 'does NOT pass'} on the held-out half. Paraphrase pairs are found by meaning only: run with ${REAL_FLAG} ${REAL_ENDPOINT_FLAG} (PM only).`);
    return wordsOk.p3 && wordsOk.p4 ? 0 : 1;
  }

  const baseUrl = deps.env['OPENAI_BASE_URL'] ?? OPENAI_BASE_URL;
  const perModel = new Map<string, { rules: RuleResult; tau: number | null }>();
  for (const spec of EVAL_MODELS) {
    print(`Model ${spec.model} (${spec.dimensions} dimensions):`);
    let embedded: Awaited<ReturnType<typeof embedAll>>;
    try {
      embedded = await embedAll(deps.makeClient(spec, baseUrl), spec);
    } catch (error) {
      // A code only: never a message.
      print(`  The embedding call failed (${error instanceof LlmError ? error.errorCode : 'error'}). No result for this model.`);
      perModel.set(spec.model, { rules: { p3: false, p4: false }, tau: null });
      continue;
    }
    const results = await collect({ model: spec.model, byId: embedded.vectors });
    const t = tuneMeaning(results, tauWords);
    const gates: Gates = { tauWords, tauMeaning: t.tau };
    const held = metrics(results, gates, 'heldOut');
    const r = rules(held, 'both');
    perModel.set(spec.model, { rules: r, tau: t.tau });
    print(`  Embedded ${REQUESTS.length} requests: ${embedded.tokens} input tokens, ${embedded.ms} ms.`);
    const cos = meanCosineByKind(results);
    print(`  Mean cosine: shared-word pairs ${fx(cos.duplicateWords ?? null)}, paraphrase pairs ${fx(cos.duplicateParaphrase ?? null)}, related ${fx(cos.related ?? null)}, unrelated ${fx(cos.unrelated ?? null)}.`);
    print(`  ${tuningLine('tau_meaning', t)}`);
    for (const line of metricLines('  With meaning, held-out half', held, 'both')) print(line);
    for (const q of results.filter((x) => x.case.half === 'heldOut' && x.case.expected.length > 0)) {
      const ids = new Set(shownFor(q, gates).map((c) => c.id));
      print(`  ${q.case.id}: ${q.case.expected.every((e) => ids.has(e)) ? 'found' : 'MISSED'}, ${ids.size} shown`);
    }
  }
  const small = perModel.get(MODEL_SMALL)!;
  const large = perModel.get(MODEL_LARGE)!;
  const choice = selectModel(small.rules, large.rules);
  const chosenTau = choice === MODEL_SMALL ? small.tau : choice === MODEL_LARGE ? large.tau : null;
  print(`Rule (ARCH §6): -small unless it fails P3 or P4 and -large passes. -small: P3 ${verdict(small.rules.p3)}, P4 ${verdict(small.rules.p4)}. -large: P3 ${verdict(large.rules.p3)}, P4 ${verdict(large.rules.p4)}.`);
  print(`Model chosen by the rule: ${choice === 'neither' ? 'neither passes; do not switch meaning matches on' : choice}.`);
  print(`Suggested tau_meaning: ${fx(chosenTau)}. Suggested tau_words in use: ${fx(tauWords)}.`);
  return choice === 'neither' ? 1 : 0;
}
