// Explanation, never a bare score (ARCH-ai-assistance §2.0.7). Worked out at read time from the live text of both requests. Pure.
import { sharedPhrases, shownPhrases, tokenizeWithWords } from '@intake/shared/engine/text/index';
import { idf, type Bm25Stats } from './bm25.ts';

export const MIN_SHARED_RARE_WORDS = 2;
export const MAX_EXCERPT_LENGTH = 200;
/** Shared rare words must be at least this long (letters): short common words such as "ai" or "page" say nothing. */
export const MIN_RARE_WORD_LENGTH = 4;
/** Phrases looked for before the shown ones are chosen (the same phrase can occur several times in a text). */
const PHRASE_POOL = 12;
export const MEANING_LABEL = 'Similar in meaning; no shared words';

export type Explanation =
  | { kind: 'phrases'; phrases: string[] }
  | { kind: 'rareWords'; words: string[] }
  | { kind: 'meaning'; label: typeof MEANING_LABEL; subjectExcerpt: string; otherExcerpt: string };

/** First sentence of `text`, at most `max` characters (cut at a word boundary with an ellipsis). */
export function firstSentence(text: string, max: number = MAX_EXCERPT_LENGTH): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const m = /^.*?[.!?](?=\s|$)/.exec(flat);
  const s = m ? m[0] : flat;
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max / 2 ? cut.slice(0, at) : cut).trimEnd()}…`;
}

/**
 * Shared words that are rare in the filtered set: stems in both texts whose IDF is in the top half of the set's vocabulary.
, of at least 4 letters. Shown in the subject's own words, rarest first. Empty when fewer than two (the caller then does not use it).
 */
export function sharedRareWords(subject: string, other: string, stats: Bm25Stats): string[] {
  const idfs = [...stats.df.keys()].map((t) => idf(stats, t)).sort((a, b) => a - b);
  if (idfs.length === 0) return [];
  const cutoff = idfs[Math.floor(idfs.length / 2)]!;
  const otherStems = new Set(tokenizeWithWords(other).map((t) => t.stem));
  const found = new Map<string, { word: string; idf: number }>();
  for (const t of tokenizeWithWords(subject)) {
    if (found.has(t.stem) || !otherStems.has(t.stem) || t.word.length < MIN_RARE_WORD_LENGTH) continue;
    const v = idf(stats, t.stem);
    if (v >= cutoff) found.set(t.stem, { word: t.word, idf: v });
  }
  const words = [...found.values()].sort((a, b) => b.idf - a.idf || (a.word < b.word ? -1 : 1)).map((f) => f.word);
  return words.length >= MIN_SHARED_RARE_WORDS ? words : [];
}

export interface ExplainInput {
  subjectText: string;
  otherText: string;
  /** Problem statements, for the side-by-side excerpts; the full text is used when absent. */
  subjectProblem?: string | undefined;
  otherProblem?: string | undefined;
  stats: Bm25Stats;
  /** The match passed the meaning gate, so excerpts may stand in when no words are shared. */
  meaningMatched: boolean;
  /** The match passed the word gate. Absent = true. A meaning-only match (false) never shows single rare words. */
  wordsMatched?: boolean | undefined;
}

/**
 * Shared phrases, shown as the exact words of the subject's own text (at most 3, 8 words each); else, for a match by words,
 * two or more shared rare words; else, for a meaning match, two excerpts labelled as similar in meaning; else undefined.
 */
export function explain(input: ExplainInput): Explanation | undefined {
  const phrases = shownPhrases(sharedPhrases(input.subjectText, input.otherText, PHRASE_POOL));
  if (phrases.length > 0) return { kind: 'phrases', phrases };
  const words = input.wordsMatched === false ? [] : sharedRareWords(input.subjectText, input.otherText, input.stats);
  if (words.length > 0) return { kind: 'rareWords', words };
  if (!input.meaningMatched) return undefined;
  const subjectExcerpt = firstSentence(input.subjectProblem?.trim() ? input.subjectProblem : input.subjectText);
  const otherExcerpt = firstSentence(input.otherProblem?.trim() ? input.otherProblem : input.otherText);
  if (subjectExcerpt === '' || otherExcerpt === '') return undefined;
  return { kind: 'meaning', label: MEANING_LABEL, subjectExcerpt, otherExcerpt };
}
