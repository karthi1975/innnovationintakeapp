// Tokens and light stems (ARCH-ai-assistance §2.0.1).

import { normalize } from './normalize.ts';
import { STOPWORDS } from './stopwords.ts';

/** Shortest stem kept after stripping a suffix (letters). */
export const MIN_STEM_LENGTH = 4;

/** A token with the word it came from (normalised, not stemmed). */
export interface Token {
  readonly stem: string;
  readonly word: string;
}

/** A token with where its word sits in the original, un-normalised text (`start` inclusive, `end` exclusive). */
export interface SpanToken extends Token {
  readonly start: number;
  readonly end: number;
}

const NON_ALNUM = /[^\p{L}\p{N}]+/u;
const LETTER_RUN = /[\p{L}\p{N}]+/gu;
const HAS_DIGIT = /\p{N}/u;

/**
 * Light stemming: plural -s and -es, -ing, -ed; the stem keeps at least 4 letters.
 * Words with a digit are kept as they are. `-es` is removed only after s, x, z, ch or sh
 * ("matches" -> "match"); otherwise a plain `-s` is removed ("services" -> "service"; "access" is left alone).
 */
export function stem(word: string): string {
  if (HAS_DIGIT.test(word)) return word;
  const keep = (s: string): boolean => s.length >= MIN_STEM_LENGTH;
  if (word.endsWith('ing') && keep(word.slice(0, -3))) return word.slice(0, -3);
  if (word.endsWith('ed') && keep(word.slice(0, -2))) return word.slice(0, -2);
  if (word.endsWith('es')) {
    const base = word.slice(0, -2);
    if (/(s|x|z|ch|sh)$/.test(base) && keep(base)) return base;
  }
  if (word.endsWith('s') && !word.endsWith('ss') && keep(word.slice(0, -1))) return word.slice(0, -1);
  return word;
}

/** Normalise, split on anything that is not a letter or digit, drop stopwords, stem. Order kept. */
export function tokenizeWithWords(text: string): Token[] {
  return tokenizeWithSpans(text).map(({ stem: s, word }) => ({ stem: s, word }));
}

/** The same tokens as `tokenizeWithWords`, each with its position in `text` as written (original words, casing and stopwords stay readable). */
export function tokenizeWithSpans(text: string): SpanToken[] {
  const out: SpanToken[] = [];
  for (const m of text.matchAll(LETTER_RUN)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    for (const word of normalize(m[0]).split(NON_ALNUM)) {
      if (word === '' || STOPWORDS.has(word)) continue;
      out.push({ stem: stem(word), word, start, end });
    }
  }
  return out;
}

/** The stems only. */
export function tokenize(text: string): string[] {
  return tokenizeWithWords(text).map((t) => t.stem);
}
