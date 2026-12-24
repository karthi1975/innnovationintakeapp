import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { locateQuote, MIN_QUOTE_LENGTH } from './locateQuote.ts';
import { normalize } from './normalize.ts';

/** The server's rule (backend/src/ai/quotes.ts `quoteIsIn`), written out from the shared normaliser. */
const quoteIsIn = (quote: string, source: string): boolean => {
  const q = normalize(quote);
  return q.length >= MIN_QUOTE_LENGTH && normalize(source).includes(q);
};

const slice = (text: string, r: unknown): string => {
  const { start, end } = r as { start: number; end: number };
  return text.slice(start, end);
};

describe('locateQuote', () => {
  it('returns the exact range of a plain match', () => {
    const text = 'Nurses spend hours phoning patients.';
    const r = locateQuote(text, 'spend hours');
    expect(r).toEqual({ start: 7, end: 18 });
    expect(slice(text, r)).toBe('spend hours');
  });

  it('matches regardless of case', () => {
    const text = 'Nurses SPEND hours';
    expect(slice(text, locateQuote(text, 'spend HOURS'))).toBe('SPEND hours');
  });

  it('matches curly quotes against straight ones, both ways', () => {
    const text = 'It is \u201Cslow\u201D and it\u2019s costly';
    expect(slice(text, locateQuote(text, 'is "slow" and it\'s'))).toBe('is \u201Cslow\u201D and it\u2019s');
    const plain = 'It is "slow" and it\'s costly';
    expect(slice(plain, locateQuote(plain, 'is \u201Cslow\u201D and it\u2019s'))).toBe('is "slow" and it\'s');
  });

  it('matches across line breaks and double spaces, and returns the original span', () => {
    const text = 'first line\n\nsecond   line  ends';
    const r = locateQuote(text, 'first line second line');
    expect(slice(text, r)).toBe('first line\n\nsecond   line');
    expect(slice(text, locateQuote(text, 'line   ends'))).toBe('line  ends');
  });

  it('ignores leading and trailing space in the quote and the text', () => {
    const text = '   padded text here   ';
    expect(slice(text, locateQuote(text, '  padded text  '))).toBe('padded text');
  });

  it('matches accents composed or decomposed', () => {
    const composed = 'Le caf\u00E9 est ouvert';
    const decomposed = 'Le cafe\u0301 est ouvert';
    expect(locateQuote(composed, 'cafe\u0301 est')).not.toBeNull();
    const r = locateQuote(decomposed, 'caf\u00E9 est');
    expect(r).not.toBeNull();
    expect(normalize(slice(decomposed, r))).toContain('caf\u00E9 est');
  });

  it('matches joined letters (ligatures, full-width)', () => {
    const text = 'the o\uFB03ce \uFF57ide field';
    const r = locateQuote(text, 'office wide field');
    expect(r).not.toBeNull();
    expect(normalize(slice(text, r))).toContain('office wide field');
    const inside = locateQuote(text, 'ffi');
    // Part of one character: a range that contains the quote, or the whole text.
    expect(inside === 'whole' || normalize(slice(text, inside)).includes('ffi')).toBe(true);
  });

  it('keeps emoji whole and maps the range after them', () => {
    const text = 'Great \uD83D\uDC4D\uD83C\uDFFD idea \uD83D\uDE00 today';
    const r = locateQuote(text, 'idea \uD83D\uDE00 today');
    expect(slice(text, r)).toBe('idea \uD83D\uDE00 today');
    const e = locateQuote(text, '\uD83D\uDC4D\uD83C\uDFFD idea');
    expect(slice(text, e)).toBe('\uD83D\uDC4D\uD83C\uDFFD idea');
    const { start, end } = r as { start: number; end: number };
    expect(text.charCodeAt(start)).toBe('i'.charCodeAt(0));
    expect(end).toBe(text.length - 0);
  });

  it('finds a quote at the very start and the very end', () => {
    const text = 'alpha beta gamma';
    expect(locateQuote(text, 'alpha')).toEqual({ start: 0, end: 5 });
    expect(locateQuote(text, 'gamma')).toEqual({ start: 11, end: 16 });
    expect(locateQuote(text, text)).toEqual({ start: 0, end: 16 });
  });

  it('returns the first of several matches', () => {
    const text = 'yes we do, yes we can, yes';
    expect(locateQuote(text, 'yes we')).toEqual({ start: 0, end: 6 });
  });

  it('returns null when the words are not there', () => {
    expect(locateQuote('nurses spend hours', 'doctors spend hours')).toBeNull();
    expect(locateQuote('nurses spend hours', 'nurses hours')).toBeNull();
  });

  it('returns null for empty input and for quotes shorter than the minimum', () => {
    expect(locateQuote('', 'abc')).toBeNull();
    expect(locateQuote('some text', '')).toBeNull();
    expect(locateQuote('some text', '   ')).toBeNull();
    expect(locateQuote('some text', 'so')).toBeNull();
    expect(locateQuote('', '')).toBeNull();
    expect(MIN_QUOTE_LENGTH).toBe(3);
  });

  it("returns 'whole' when the words are there but cannot be mapped to characters", () => {
    // Greek final sigma: lower-casing depends on the neighbours, so per-character mapping disagrees.
    const text = 'A\u03A3 x';
    const quote = 'a\u03C2 x';
    expect(quoteIsIn(quote, text)).toBe(true);
    expect(locateQuote(text, quote)).toBe('whole');
  });

  it('handles 20,000 characters well under 50 ms', () => {
    const word = 'The nurses \u201Cspend\u201D hours\n phoning  patients. ';
    const text = word.repeat(Math.ceil(20_000 / word.length)).slice(0, 20_000) + ' needle in the end';
    locateQuote(text, 'needle in the end'); // warm up
    // The fastest of five: a computer that is busy for a moment slows one try, slow code slows them all.
    const fastest = (run: () => void): number => Math.min(...Array.from({ length: 5 }, () => {
      const t0 = performance.now();
      run();
      return performance.now() - t0;
    }));
    expect(slice(text, locateQuote(text, 'needle in the end'))).toBe('needle in the end');
    expect(locateQuote(text, 'not anywhere in this text')).toBeNull();
    expect(fastest(() => locateQuote(text, 'needle in the end'))).toBeLessThan(50);
    expect(fastest(() => locateQuote(text, 'not anywhere in this text'))).toBeLessThan(50);
  });
});

describe('locateQuote agrees with quoteIsIn (property)', () => {
  const alphabet = [
    'a', 'B', 'c', 'e', ' ', '  ', '\n', '\t', '\u00A0', '\u3000', '"', "'", '\u201C', '\u201D', '\u2018', '\u2019',
    '\u00E9', 'e\u0301', '\uFB01', '\uFB03', '\uFF21', '\uFF41', '\u2460', '\u00BD', '\uD83D\uDE00', '\uD83D\uDC4D\uD83C\uDFFD',
    '\u0130', '\u03A3', '\u03C3', '\u03C2', '\u1E9E', '\u0041\u030A', '\u212B', '\u1100\u1161', '\uAC00', '\u200D', '.',
  ];
  const piece = fc.constantFrom(...alphabet);
  const text = fc.array(piece, { maxLength: 40 }).map((a) => a.join(''));

  it('finds a quote exactly when quoteIsIn does, with a range whose normal form contains it', () => {
    fc.assert(
      fc.property(text, text, (src, q) => {
        const r = locateQuote(src, q);
        expect(r !== null).toBe(quoteIsIn(q, src));
        if (r !== null && r !== 'whole') {
          expect(r.start).toBeGreaterThanOrEqual(0);
          expect(r.end).toBeLessThanOrEqual(src.length);
          expect(r.start).toBeLessThan(r.end);
          expect(normalize(src.slice(r.start, r.end))).toContain(normalize(q));
        }
      }),
      { numRuns: 3000 },
    );
  });

  it('finds every slice of a text it was cut from', () => {
    fc.assert(
      fc.property(text, fc.nat(60), fc.nat(60), (src, a, b) => {
        const from = Math.min(a, src.length);
        const q = src.slice(from, from + 1 + b);
        const r = locateQuote(src, q);
        expect(r !== null).toBe(quoteIsIn(q, src));
        if (r !== null && r !== 'whole') expect(normalize(src.slice(r.start, r.end))).toContain(normalize(q));
      }),
      { numRuns: 3000 },
    );
  });

  it('is unchanged by wrapping the quote in odd spacing or quote style', () => {
    fc.assert(
      fc.property(text, (src) => {
        const q = src.slice(0, 12).replace(/ /g, '  \n ').replace(/"/g, '\u201C');
        expect(locateQuote(src, q) !== null).toBe(quoteIsIn(q, src));
      }),
      { numRuns: 1000 },
    );
  });
});
