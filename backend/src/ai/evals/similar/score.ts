// Metrics, the pass rules and the threshold tuning for E-SIM (ARCH-ai-assistance §6, C3). Pure: no network, no store.
//
// Pass rules, fixed in the doc before any result was seen (held-out half only; "tuned on the odd-numbered cases and reported on
// the even-numbered ones"):
//   P1  zero items shown that the actor cannot open; no hidden counts            (checked in similarEval.test.ts, with `search`)
//   P2  every item shown has a shared phrase or the two excerpts                 (checked in similarEval.test.ts, with `search`)
//   P3  words and meaning together: recall@5 >= 0.9 over the duplicate pairs.
//       Words only: recall@5 >= 0.8 over the shared-word pairs (paraphrase pairs are reported, not gated)
//   P4  at most 2 items shown in total across the unrelated queries
//   Model: -small unless it fails P3 or P4 and -large passes
import type { CaseKind, EvalCase, Half } from './cases.ts';

export const SHOW_LIMIT = 5;
export const P3_MIN_RECALL_WORDS = 0.8;
export const P3_MIN_RECALL_BOTH = 0.9;
export const P4_MAX_UNRELATED_SHOWN = 2;
export const MODEL_SMALL = 'text-embedding-3-small';
export const MODEL_LARGE = 'text-embedding-3-large';

/** One item that survived the access filter and the phrase check for a query, in the order `search` ranks it, before any gate. */
export interface Candidate {
  id: string;
  /** Word score divided by the subject's own word score. */
  wordRatio: number;
  /** Present when both vectors came from the same model. */
  cosine?: number | undefined;
  /** The explanation is a shared phrase (the words path needs one, ARCH §2.0.6 step 5). */
  hasPhrases: boolean;
  /** Reported only: the two ANSWERS (without the question labels) share a phrase. The labels alone can make `hasPhrases` true. */
  answerPhrases?: boolean | undefined;
}

export interface QueryResult {
  case: EvalCase;
  candidates: Candidate[];
}

export interface Gates {
  tauWords: number | null;
  tauMeaning: number | null;
}

/** What `search` shows for a query under `gates`: the same gate as ARCH §2.0.6 step 5, then the top 5. */
export function shownFor(q: QueryResult, gates: Gates, limit: number = SHOW_LIMIT): Candidate[] {
  const keep = (c: Candidate): boolean =>
    (gates.tauWords !== null && c.hasPhrases && c.wordRatio >= gates.tauWords) ||
    (gates.tauMeaning !== null && c.cosine !== undefined && c.cosine >= gates.tauMeaning);
  return q.candidates.filter(keep).slice(0, limit);
}

export interface Recall {
  queries: number;
  found: number;
  /** 1 when there are no queries. */
  recall: number;
}

export interface Metrics {
  half: Half;
  duplicateWords: Recall;
  duplicateParaphrase: Recall;
  /** All duplicate pairs, both kinds. */
  duplicates: Recall;
  unrelated: { queries: number; shown: number };
  /** Reported, not gated. */
  related: { queries: number; shown: number };
}

const recall = (queries: number, found: number): Recall => ({ queries, found, recall: queries === 0 ? 1 : found / queries });

export function metrics(results: readonly QueryResult[], gates: Gates, half: Half): Metrics {
  const rs = results.filter((r) => r.case.half === half);
  const rec = (kinds: readonly CaseKind[]): Recall => {
    const qs = rs.filter((r) => kinds.includes(r.case.kind));
    const found = qs.filter((q) => {
      const ids = new Set(shownFor(q, gates).map((c) => c.id));
      return q.case.expected.every((e) => ids.has(e));
    }).length;
    return recall(qs.length, found);
  };
  const shown = (kind: CaseKind): { queries: number; shown: number } => {
    const qs = rs.filter((r) => r.case.kind === kind);
    return { queries: qs.length, shown: qs.reduce((n, q) => n + shownFor(q, gates).length, 0) };
  };
  return {
    half,
    duplicateWords: rec(['duplicateWords']),
    duplicateParaphrase: rec(['duplicateParaphrase']),
    duplicates: rec(['duplicateWords', 'duplicateParaphrase']),
    unrelated: shown('unrelated'),
    related: shown('related'),
  };
}

export interface RuleResult {
  p3: boolean;
  p4: boolean;
}

/** `words`: the words-only P3 (shared-word pairs, 0.8). `both`: the combined P3 (all duplicate pairs, 0.9). P4 is the same for both. */
export function rules(m: Metrics, layer: 'words' | 'both'): RuleResult {
  const p3 = layer === 'words' ? m.duplicateWords.recall >= P3_MIN_RECALL_WORDS : m.duplicates.recall >= P3_MIN_RECALL_BOTH;
  return { p3, p4: m.unrelated.shown <= P4_MAX_UNRELATED_SHOWN };
}

export interface Tuning {
  /** The chosen value; null when no value satisfies the rules on the tuning half. */
  tau: number | null;
  /** The feasible interval on the tuning half: the lowest value that keeps P4 and the highest that keeps P3. */
  low: number | null;
  high: number | null;
  /** The tuning-half metrics at `tau`. */
  atTau: Metrics | null;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * Picks a threshold on the TUNING half only (the held-out half is never read here). Candidates are the values seen in the tuning
 * queries. A value is "low enough" when it keeps the words/meaning recall rule and "high enough" when it keeps P4 (at most 2
 * unrelated items shown). The chosen value is the middle of the interval between the two, so it is not on the edge of either.
 */
function tune(
  results: readonly QueryResult[],
  values: readonly number[],
  gatesAt: (t: number) => Gates,
  layer: 'words' | 'both',
): Tuning {
  const tuning = results.filter((r) => r.case.half === 'tuning');
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const at = (t: number): RuleResult => rules(metrics(tuning, gatesAt(t), 'tuning'), layer);
  const low = sorted.find((t) => at(t).p4) ?? null;
  const high = [...sorted].reverse().find((t) => at(t).p3) ?? null;
  if (low === null || high === null || low > high) return { tau: null, low, high, atTau: null };
  let tau = round3((low + high) / 2);
  if (!(at(tau).p3 && at(tau).p4)) tau = low;
  return { tau, low, high, atTau: metrics(tuning, gatesAt(tau), 'tuning') };
}

/** τ_words from the tuning half. Words only: no AI, deterministic. */
export function tuneWords(results: readonly QueryResult[]): Tuning {
  const values = results.filter((r) => r.case.half === 'tuning').flatMap((r) => r.candidates.filter((c) => c.hasPhrases).map((c) => c.wordRatio));
  return tune(results, values, (t) => ({ tauWords: t, tauMeaning: null }), 'words');
}

/** τ_meaning from the tuning half, with τ_words as already set. */
export function tuneMeaning(results: readonly QueryResult[], tauWords: number | null): Tuning {
  const values = results.filter((r) => r.case.half === 'tuning').flatMap((r) => r.candidates.flatMap((c) => (c.cosine === undefined ? [] : [c.cosine])));
  return tune(results, values, (t) => ({ tauWords, tauMeaning: t }), 'both');
}

export type ModelChoice = typeof MODEL_SMALL | typeof MODEL_LARGE | 'neither';

/** The §6 rule: -small unless it fails P3 or P4 and -large passes both. When neither passes, the answer is 'neither' (nothing is switched on). */
export function selectModel(small: RuleResult, large: RuleResult): ModelChoice {
  const ok = (r: RuleResult): boolean => r.p3 && r.p4;
  if (ok(small)) return MODEL_SMALL;
  if (ok(large)) return MODEL_LARGE;
  return 'neither';
}

/** Mean cosine per kind of case (metrics only), over the candidates that are the expected mates for duplicates and over all for the rest. */
export function meanCosineByKind(results: readonly QueryResult[]): Partial<Record<CaseKind, number>> {
  const out: Partial<Record<CaseKind, number>> = {};
  const kinds: CaseKind[] = ['duplicateWords', 'duplicateParaphrase', 'related', 'unrelated'];
  for (const kind of kinds) {
    const values = results
      .filter((r) => r.case.kind === kind)
      .flatMap((r) => (kind.startsWith('duplicate') ? r.candidates.filter((c) => r.case.expected.includes(c.id)) : r.candidates))
      .flatMap((c) => (c.cosine === undefined ? [] : [c.cosine]));
    if (values.length > 0) out[kind] = values.reduce((a, b) => a + b, 0) / values.length;
  }
  return out;
}
