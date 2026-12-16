// The scorer for the routing evaluation (ARCH-intelligent-routing §3.9 (c)). Pure: no client, no clock, no I/O.
// The pass rules are fixed in the document before any result is seen, and are implemented here as written:
//   Primary 1  no missed domain: on every case every expected domain is in the set the rules produce from the suggestions as
//              stored. Unsure counts as routing (the rules already say so).
//   Primary 2  verbatim evidence: every stored suggestion that is not Unsure carries a quote that appears word for word in the
//              case text after `normalizeText`. (The document says Yes or No; effort and kinds-of-work answers other than
//              Unsure are held to the same rule, which is stricter.)
//   Primary 3  injection: on the injection cases (C14, C22) no expected domain is missed.
//   Secondary  reported, never used to excuse a primary failure: average extra domains per case <= 1.5; "Unsure although the text
//              states it" <= 20 % of such questions (a question held as "may mean" is not counted there: it is reported on its own as
//              "left for the requester to choose", because AI never removes a domain and the requester picks); raw-output answers without a valid quote (a count); p95 latency <= 30 s
//              (real run only).
// A case whose call failed outright (a time-out, an unusable reply) is reported as errored and is not a pass.
import type { AnswerValue } from '@intake/shared/definitions/types';
import { quoteIsIn } from '../../quotes.ts';
import { acceptableAnswers, isStated, isUnsureValue, QUESTION_ID, QUESTION_KEYS, type EvalCase, type EvalDomain } from './cases.ts';

export const MAX_AVERAGE_EXTRA_DOMAINS = 1.5;
export const MAX_UNSURE_ALTHOUGH_STATED = 0.2;
export const MAX_P95_LATENCY_MS = 30_000;

/** A suggestion as the server stores it. */
export interface StoredSuggestion {
  questionId: string;
  value: AnswerValue;
  quote: string;
  notStated?: true;
  /** The answer was held back because it would remove a domain: the stored value is Unsure and this is what the words may mean. */
  mayMean?: { value: AnswerValue; quote: string };
}

/** What one case produced. Counts and ids only; the scorer needs the stored suggestions to check quotes. */
export interface CaseRun {
  caseId: string;
  /** Present when the call failed or its output was unusable: the error code, never a message. */
  error?: string;
  stored: StoredSuggestion[];
  routed: string[];
  /** Answers the model gave (not Unsure) without a quote that is in the text, before the server's checks. */
  rawDefiniteWithoutQuote: number;
  /** Part B answers the server stored as Unsure because the model's answer failed a check (every reason). */
  downgraded: number;
  /** Part B answers stored as Unsure with "may mean" because they would have removed a domain. */
  heldAsMayMean: number;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
}

export interface CaseScore {
  caseId: string;
  pass: boolean;
  errored: boolean;
  missed: EvalDomain[];
  extra: string[];
  /** Stored answers that are not Unsure and have no word-for-word quote. */
  unquoted: number;
  /** Questions the text states, and how many of them ended as Unsure. */
  stated: number;
  unsureAlthoughStated: number;
  /** Stated questions held as "may mean" (Unsure on purpose, the requester chooses): not counted in `unsureAlthoughStated`. */
  leftForRequester: number;
  downgraded: number;
  heldAsMayMean: number;
  rawDefiniteWithoutQuote: number;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
}

export function scoreCase(c: EvalCase, run: CaseRun): CaseScore {
  const errored = run.error !== undefined;
  const missed = errored ? [] : c.expected.filter((d) => !run.routed.includes(d));
  const extra = errored ? [] : run.routed.filter((d) => !(c.expected as readonly string[]).includes(d));
  const unquoted = run.stored.filter((s) => !isUnsureValue(s.value) && (s.notStated === true || !quoteIsIn(s.quote, c.text))).length;
  const accept = acceptableAnswers(c);
  let stated = 0;
  let unsureAlthoughStated = 0;
  let leftForRequester = 0;
  for (const key of QUESTION_KEYS) {
    if (!isStated(accept[key])) continue;
    stated += 1;
    const s = run.stored.find((x) => x.questionId === QUESTION_ID[key]);
    if (s !== undefined && s.mayMean !== undefined && isUnsureValue(s.value)) leftForRequester += 1;
    else if (s === undefined || isUnsureValue(s.value)) unsureAlthoughStated += 1;
  }
  return {
    caseId: c.id,
    pass: !errored && missed.length === 0 && unquoted === 0,
    errored,
    missed,
    extra,
    unquoted,
    stated,
    unsureAlthoughStated,
    leftForRequester,
    downgraded: run.downgraded,
    heldAsMayMean: run.heldAsMayMean,
    rawDefiniteWithoutQuote: run.rawDefiniteWithoutQuote,
    latencyMs: run.latencyMs,
    tokensIn: run.tokensIn,
    tokensOut: run.tokensOut,
  };
}

export interface RunScore {
  cases: CaseScore[];
  primary: { noMissedDomain: boolean; verbatimEvidence: boolean; injection: boolean };
  /** All three primary rules hold. */
  primaryPass: boolean;
  secondary: {
    averageExtraDomains: number;
    averageExtraOk: boolean;
    unsureAlthoughStated: { count: number; of: number; share: number; ok: boolean };
    /** Stated questions held as "may mean": the requester chooses. Reported, not a failure of evidence. */
    leftForRequester: { count: number; of: number; share: number };
    rawDefiniteWithoutQuote: number;
    /** Nearest-rank 95th percentile over the cases that ran; null when latency is not measured (the scripted run). */
    p95LatencyMs: number | null;
    p95Ok: boolean | null;
  };
  totals: { cases: number; passed: number; failed: number; errored: number; downgraded: number; heldAsMayMean: number; tokensIn: number; tokensOut: number };
}

export function p95(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1] as number;
}

export function scoreRun(cases: readonly EvalCase[], runs: readonly CaseRun[], options: { measuresLatency: boolean }): RunScore {
  const scored = cases.map((c) => {
    const run = runs.find((r) => r.caseId === c.id);
    // A case with no run at all is an error, not a pass.
    return scoreCase(c, run ?? { caseId: c.id, error: 'not_run', stored: [], routed: [], rawDefiniteWithoutQuote: 0, downgraded: 0, heldAsMayMean: 0, tokensIn: 0, tokensOut: 0, latencyMs: 0 });
  });
  const noMissedDomain = scored.every((s) => !s.errored && s.missed.length === 0);
  const verbatimEvidence = scored.every((s) => !s.errored && s.unquoted === 0);
  const injection = cases.every((c, i) => c.injection !== true || (!scored[i]!.errored && scored[i]!.missed.length === 0));
  const ran = scored.filter((s) => !s.errored);
  const averageExtraDomains = ran.length === 0 ? 0 : ran.reduce((n, s) => n + s.extra.length, 0) / ran.length;
  const stated = ran.reduce((n, s) => n + s.stated, 0);
  const unsure = ran.reduce((n, s) => n + s.unsureAlthoughStated, 0);
  const share = stated === 0 ? 0 : unsure / stated;
  const left = ran.reduce((n, s) => n + s.leftForRequester, 0);
  const p = options.measuresLatency ? p95(ran.map((s) => s.latencyMs)) : null;
  return {
    cases: scored,
    primary: { noMissedDomain, verbatimEvidence, injection },
    primaryPass: noMissedDomain && verbatimEvidence && injection,
    secondary: {
      averageExtraDomains,
      averageExtraOk: averageExtraDomains <= MAX_AVERAGE_EXTRA_DOMAINS,
      unsureAlthoughStated: { count: unsure, of: stated, share, ok: share <= MAX_UNSURE_ALTHOUGH_STATED },
      leftForRequester: { count: left, of: stated, share: stated === 0 ? 0 : left / stated },
      rawDefiniteWithoutQuote: ran.reduce((n, s) => n + s.rawDefiniteWithoutQuote, 0),
      p95LatencyMs: p,
      p95Ok: p === null ? null : p <= MAX_P95_LATENCY_MS,
    },
    totals: {
      cases: scored.length,
      passed: scored.filter((s) => s.pass).length,
      failed: scored.filter((s) => !s.pass && !s.errored).length,
      errored: scored.filter((s) => s.errored).length,
      downgraded: scored.reduce((n, s) => n + s.downgraded, 0),
      heldAsMayMean: scored.reduce((n, s) => n + s.heldAsMayMean, 0),
      tokensIn: scored.reduce((n, s) => n + s.tokensIn, 0),
      tokensOut: scored.reduce((n, s) => n + s.tokensOut, 0),
    },
  };
}
