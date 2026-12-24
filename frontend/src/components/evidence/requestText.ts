/**
 * Which answer holds a quote, or why none does (ARCH-evidence-desk ADR-E3). Pure: no React, no screen state.
 *
 * `answers` lists EVERY question the page shows, in reading order, answered or not. A question that is not in the list is
 * "a question this page does not show"; one in the list with no text is an answer that is gone.
 */
import { locateQuote, MIN_QUOTE_LENGTH, normalize, type QuoteRange } from '@intake/shared/engine/text/index';

export interface RequestAnswer {
  questionId: string;
  label: string;
  /** The answer as the page draws it (`formatAnswer`). '' when not answered. */
  text: string;
  /** The answer as the server checked quotes against (`formatAnswerText`), when it can differ from `text`. */
  serverText?: string;
  /** True for answers the AI never reads (people, the sponsor, `aiExcluded`). Never searched as "another answer". */
  aiExcluded?: boolean;
}

/** What a claim says about where its words came from. `questionId` is absent on drafts made before the id was stored. */
export interface QuoteSource {
  quote: string;
  questionId?: string | undefined;
  label?: string | undefined;
  /** Mark the whole answer the id names, whatever its length (a reason that points at an answer, not at words in it). */
  whole?: boolean | undefined;
}

export type Place =
  | {
      kind: 'here';
      questionId: string;
      label: string;
      /** The answer as the page draws it: the text `range` points into. */
      text: string;
      /** In `text` of that answer, or 'whole' when only the whole answer can be marked. */
      range: QuoteRange | 'whole';
      /** How many OTHER answers hold the same words. */
      otherCount: number;
    }
  | { kind: 'gone' }
  | { kind: 'notShown' };

const GONE: Place = { kind: 'gone' };

/** The first range found in the answer: the text on screen first, then the server's form (which marks the whole answer). */
function findIn(answer: RequestAnswer, quote: string): QuoteRange | 'whole' | null {
  const shown = locateQuote(answer.text, quote);
  if (shown !== null) return shown;
  if (answer.serverText !== undefined && answer.serverText !== answer.text && locateQuote(answer.serverText, quote) !== null) return 'whole';
  return null;
}

export function locatePlace(answers: readonly RequestAnswer[], source: QuoteSource): Place {
  if (source.whole === true && source.questionId !== undefined) {
    const one = answers.find((a) => a.questionId === source.questionId);
    if (one === undefined) return { kind: 'notShown' };
    if (one.text === '') return GONE;
    return { kind: 'here', questionId: one.questionId, label: one.label, text: one.text, range: 'whole', otherCount: 0 };
  }
  if (normalize(source.quote).length < MIN_QUOTE_LENGTH) return GONE;
  const named = source.questionId === undefined ? undefined : answers.find((a) => a.questionId === source.questionId);
  if (source.questionId !== undefined && named === undefined) return { kind: 'notShown' };

  // 1. The answer the id names; with no id, the one answer whose question has that label.
  const byLabel = source.label === undefined ? [] : answers.filter((a) => a.label === source.label);
  const first = named ?? (byLabel.length === 1 ? byLabel[0] : undefined);
  const searchable = answers.filter((a) => a.aiExcluded !== true);

  const hit = (a: RequestAnswer): { answer: RequestAnswer; range: QuoteRange | 'whole' } | null => {
    const range = findIn(a, source.quote);
    return range === null ? null : { answer: a, range };
  };
  let found = first === undefined ? null : hit(first);
  // 2. Else the other answers, in reading order, skipping those the AI is never given.
  if (found === null) {
    for (const a of searchable) {
      if (a === first) continue;
      found = hit(a);
      if (found !== null) break;
    }
  }
  if (found === null) return GONE;
  const chosen = found.answer;
  const otherCount = searchable.filter((a) => a !== chosen && findIn(a, source.quote) !== null).length;
  return { kind: 'here', questionId: chosen.questionId, label: chosen.label, text: chosen.text, range: found.range, otherCount };
}

/** Longest stretch read out when the words are marked. */
export const ANNOUNCE_MAX = 300;

/** At most `ANNOUNCE_MAX` characters of `text` around the marked words, with an ellipsis where it was cut. */
export function contextAround(text: string, range: QuoteRange | 'whole'): string {
  if (text.length <= ANNOUNCE_MAX) return text;
  const from = range === 'whole' ? 0 : Math.max(0, Math.min(range.start, text.length - ANNOUNCE_MAX));
  const to = Math.min(text.length, from + ANNOUNCE_MAX);
  // Centre the words when they are shorter than the window.
  let a = from;
  let b = to;
  if (range !== 'whole') {
    const spare = ANNOUNCE_MAX - (range.end - range.start);
    if (spare > 0) {
      a = Math.max(0, range.start - Math.floor(spare / 2));
      b = Math.min(text.length, a + ANNOUNCE_MAX);
      a = Math.max(0, b - ANNOUNCE_MAX);
    }
  }
  return `${a > 0 ? '\u2026' : ''}${text.slice(a, b).trim()}${b < text.length ? '\u2026' : ''}`;
}
