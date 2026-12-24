// Find where a quote sits in a text, so the page can mark the requester's exact words (ARCH-evidence-desk ADR-E3).
// It finds a quote exactly when the server's `quoteIsIn` (backend/src/ai/quotes.ts) does: both use `normalize`.

import { normalize } from './normalize.ts';

/** Shortest quote accepted (characters, after normalising). Must equal MIN_QUOTE_LENGTH in backend/src/ai/quotes.ts. */
export const MIN_QUOTE_LENGTH = 3;

/** A range in the ORIGINAL text: `text.slice(start, end)`. */
export interface QuoteRange {
  start: number;
  end: number;
}

/** `'whole'`: the words are there, but cannot be tied to exact characters. `null`: not there. */
export type QuoteLocation = QuoteRange | 'whole' | null;

const MARK = /^\p{M}$/u;
const SPACE = /\s/;

/** Normalised text plus, for each of its characters, the original range of the character it came from. */
function mapNormalised(text: string): { norm: string; starts: number[]; ends: number[] } {
  const out: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let i = 0;
  while (i < text.length) {
    // One unit: a code point plus the marks and joiners that attach to it, so composing never splits a unit.
    const first = text.codePointAt(i) as number;
    let j = i + (first > 0xffff ? 2 : 1);
    while (j < text.length) {
      const cp = text.codePointAt(j) as number;
      if (cp !== 0x200d && !MARK.test(String.fromCodePoint(cp))) break;
      j += cp > 0xffff ? 2 : 1;
    }
    const piece = text
      .slice(i, j)
      .normalize('NFKC')
      .replace(/[‘’‛]/g, "'")
      .replace(/[“”‟]/g, '"')
      .toLowerCase();
    for (const ch of piece) {
      if (SPACE.test(ch)) {
        if (out.length === 0 || out[out.length - 1] === ' ') continue;
        out.push(' ');
      } else {
        out.push(ch);
      }
      for (let k = 0; k < ch.length; k++) {
        starts.push(i);
        ends.push(j);
      }
    }
    i = j;
  }
  // Trim a trailing space, as `normalize` does.
  while (out.length > 0 && out[out.length - 1] === ' ') {
    out.pop();
    starts.pop();
    ends.pop();
  }
  return { norm: out.join(''), starts, ends };
}

/**
 * Where `quote` is in `text`. The first match, as a range of the original text whose normal form contains the
 * quote. `'whole'` when the words are there but the range cannot be worked out safely; `null` when they are not.
 */
export function locateQuote(text: string, quote: string): QuoteLocation {
  const q = normalize(quote);
  if (q.length < MIN_QUOTE_LENGTH) return null;
  if (!normalize(text).includes(q)) return null;

  const { norm, starts, ends } = mapNormalised(text);
  // The per-unit rebuild must agree with the real normaliser, or the map cannot be trusted.
  const at = norm.indexOf(q);
  if (at < 0) return 'whole';
  const start = starts[at] as number;
  const end = ends[at + q.length - 1] as number;
  if (start >= end || !normalize(text.slice(start, end)).includes(q)) return 'whole';
  return { start, end };
}
