import { describe, expect, it } from 'vitest';
import { normalizeText, quoteIsIn } from '../../src/ai/quotes.ts';

const SOURCE = 'Our nurses spend hours\n  phoning patients after discharge.  It is “slow” and costly.';

describe('quote verification', () => {
  it('normalises whitespace, case and curly quotes', () => {
    expect(normalizeText('  A \n\t b  “C”  ')).toBe('a b "c"');
  });

  it('accepts a quote that occurs in the source once whitespace and case are ignored', () => {
    expect(quoteIsIn('NURSES spend hours phoning patients', SOURCE)).toBe(true);
    expect(quoteIsIn('It is "slow" and costly', SOURCE)).toBe(true);
  });

  it('rejects text that is not in the source, an empty quote, and a too-short quote', () => {
    expect(quoteIsIn('doctors spend hours', SOURCE)).toBe(false);
    expect(quoteIsIn('', SOURCE)).toBe(false);
    expect(quoteIsIn('  ', SOURCE)).toBe(false);
    expect(quoteIsIn('ou', SOURCE)).toBe(false);
  });

  it('rejects a quote stitched from two separate places (not contiguous)', () => {
    expect(quoteIsIn('nurses spend hours costly', SOURCE)).toBe(false);
  });
});
