import { describe, expect, it } from 'vitest';
import { normalize } from '@intake/shared/engine/text/index';
import { normalizeText } from '../../src/ai/quotes.ts';

const FIXTURES = [
  '',
  '   ',
  'Plain sentence.',
  '  MIXED   Case\tand\nnewlines  ',
  '“Curly” and ‘single’ quotes, it’s ‛odd’ ‟too”',
  'Full-width ＡＢＣ １２３ and ligature ﬁle, ½ and ™',
  'Accents: Café Ünïcode İstanbul ß',
  'Non-breaking space and em space',
  'Digits 24/7 and acronyms HIPAA, SMS, EHR.',
];

describe('shared normalize equals quotes.normalizeText', () => {
  it.each(FIXTURES.map((f) => [JSON.stringify(f), f] as const))('fixture %s', (_n, f) => {
    expect(normalize(f)).toBe(normalizeText(f));
  });
});
