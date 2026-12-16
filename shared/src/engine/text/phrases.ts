// Shared phrases: how a match is explained (ARCH-ai-assistance §2.0.7).

import { tokenizeWithSpans } from './tokenize.ts';

export const MAX_SHARED_PHRASES = 5;
export const MIN_PHRASE_TOKENS = 2;

export interface SharedPhrase {
  /** The stems of the run. */
  readonly tokens: readonly string[];
  /** The run in the subject's own (normalised) words. */
  readonly text: string;
  /**
   * The same run as the subject wrote it: the exact stretch of the subject's own text from the first to the last word of the run,
   * with its original casing, stopwords and punctuation between the words. When the run straddles a sentence end, the part with the most words.
   */
  readonly span: string;
}

const SENTENCE_BREAK = /[.!?;:\n]+/;
const wordCount = (t: string): number => t.split(/\s+/).filter((w) => w !== '').length;

/** A run can straddle a sentence end (the matcher ignores punctuation); show the part with the most words. */
function longestSentencePart(raw: string): string {
  let best = '';
  for (const part of raw.split(SENTENCE_BREAK)) if (wordCount(part) > wordCount(best)) best = part;
  return best.trim();
}

/** How many words of a span are shown. */
export const MAX_SPAN_WORDS = 8;
/** How many phrases are shown. */
export const MAX_SHOWN_PHRASES = 3;

/** At most `maxWords` words of `span`, cut at a word boundary, with an ellipsis when something was left out. */
export function trimSpan(span: string, maxWords: number = MAX_SPAN_WORDS): string {
  const words = span.trim().split(/\s+/).filter((w) => w !== '');
  return words.length <= maxWords ? words.join(' ') : `${words.slice(0, maxWords).join(' ')}…`;
}

/**
 * What staff read: each phrase's `span` trimmed to `maxWords`, longest first, without duplicates (case-insensitive) and without a
 * phrase contained in a longer one already kept; at most `max`.
 */
export function shownPhrases(phrases: readonly SharedPhrase[], max: number = MAX_SHOWN_PHRASES, maxWords: number = MAX_SPAN_WORDS): string[] {
  const candidates = phrases
    .map((p, i) => ({ shown: trimSpan(p.span, maxWords), i }))
    .filter((c) => c.shown !== '')
    .sort((a, b) => b.shown.split(' ').length - a.shown.split(' ').length || a.i - b.i);
  const kept: string[] = [];
  const key = (t: string) => t.replace(/…$/, '').toLowerCase();
  for (const c of candidates) {
    if (kept.length >= max) break;
    const k = key(c.shown);
    if (kept.some((o) => key(o).includes(k))) continue;
    kept.push(c.shown);
  }
  return kept;
}

/**
 * Runs of two or more consecutive stemmed tokens (stopwords dropped) that occur in both texts,
 * longest first (ties: earlier in the subject). A token position is used by one phrase only.
 * At most `limit` phrases (default 5).
 */
export function sharedPhrases(subject: string, other: string, limit: number = MAX_SHARED_PHRASES): SharedPhrase[] {
  const a = tokenizeWithSpans(subject);
  const b = tokenizeWithSpans(other);
  const usedA = new Array<boolean>(a.length).fill(false);
  const usedB = new Array<boolean>(b.length).fill(false);
  const out: SharedPhrase[] = [];

  while (out.length < limit) {
    let bestLen = 0;
    let bestI = -1;
    let bestJ = -1;
    for (let i = 0; i < a.length; i++) {
      if (usedA[i]) continue;
      for (let j = 0; j < b.length; j++) {
        if (usedB[j]) continue;
        let n = 0;
        while (
          i + n < a.length && j + n < b.length &&
          !usedA[i + n] && !usedB[j + n] &&
          a[i + n]!.stem === b[j + n]!.stem
        ) n++;
        if (n > bestLen) { bestLen = n; bestI = i; bestJ = j; }
      }
    }
    if (bestLen < MIN_PHRASE_TOKENS) break;
    for (let n = 0; n < bestLen; n++) { usedA[bestI + n] = true; usedB[bestJ + n] = true; }
    const run = a.slice(bestI, bestI + bestLen);
    const raw = subject.slice(run[0]!.start, run[run.length - 1]!.end);
    out.push({ tokens: run.map((t) => t.stem), text: run.map((t) => t.word).join(' '), span: longestSentencePart(raw) });
  }
  return out;
}
