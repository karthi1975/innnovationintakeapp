import { describe, expect, it } from 'vitest';
import { normalize, sharedPhrases, shownPhrases, trimSpan, stem, tokenize, STOPWORDS } from './index.ts';

describe('normalize', () => {
  it('applies NFKC, straight quotes, collapsed spaces, lower case', () => {
    expect(normalize('  “Hello”   It’s\tFULL ｗｉｄｅ \n')).toBe('"hello" it\'s full wide');
  });
});

describe('stem', () => {
  it.each([
    ['reminders', 'reminder'], ['testing', 'test'], ['approved', 'approv'], ['matches', 'match'],
    ['services', 'service'], ['access', 'access'], ['bed', 'bed'], ['sing', 'sing'], 
    ['ehrs', 'ehrs'], ['covid19', 'covid19'], ['ai2s', 'ai2s'],
  ] as [string, string][])('%s -> %s', (w, s) => {
    expect(stem(w)).toBe(s);
  });
  it('keeps a stem of at least 4 letters', () => {
    expect(stem('using')).toBe('using');
    expect(stem('tests')).toBe('test');
    expect(stem('cats')).toBe('cats');
  });
});

describe('tokenize', () => {
  it('splits on non letters or digits, drops stopwords, stems, keeps digits and acronyms', () => {
    expect(tokenize('The patients are receiving SMS reminders, 24/7 (HIPAA)!')).toEqual(
      ['patient', 'receiv', 'sms', 'reminder', '24', '7', 'hipaa'],
    );
  });
  it('is case and quote insensitive and handles empty input', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize('   ')).toEqual([]);
    expect(tokenize('It’s Apple')).toEqual(tokenize("it's apple"));
  });
  it('has no stopword in its output', () => {
    for (const t of tokenize([...STOPWORDS].join(' '))) expect(STOPWORDS.has(t)).toBe(false);
    expect(tokenize([...STOPWORDS].join(' '))).toEqual([]);
  });
});

describe('sharedPhrases', () => {
  it('returns the longest runs first, in the subject words', () => {
    const subject = 'We need appointment reminder texts for the clinic patients, and a secure patient portal login';
    const other = 'A secure patient portal login for clinics; also appointment reminders texts';
    const p = sharedPhrases(subject, other);
    expect(p[0]!.text).toBe('secure patient portal login');
    expect(p[0]!.tokens).toEqual(['secure', 'patient', 'portal', 'login']);
    expect(p.map((x) => x.tokens.length)).toEqual([...p.map((x) => x.tokens.length)].sort((x, y) => y - x));
    expect(p.some((x) => x.text === 'appointment reminder texts')).toBe(true);
  });
  it('needs two or more consecutive tokens, and returns nothing otherwise', () => {
    expect(sharedPhrases('alpha beta gamma', 'gamma delta alpha')).toEqual([]);
    expect(sharedPhrases('', 'anything here')).toEqual([]);
  });
  it('limits to 5 and uses a position once', () => {
    const words = ['aaaa bbbb', 'cccc dddd', 'eeee ffff', 'gggg hhhh', 'iiii jjjj', 'kkkk llll', 'mmmm nnnn'];
    const s = words.join(' yyyy ');
    const o = words.join(' zzzz ');
    expect(sharedPhrases(s, o)).toHaveLength(5);
    expect(sharedPhrases('aaaa bbbb', 'aaaa bbbb aaaa bbbb')).toHaveLength(1);
    expect(sharedPhrases(s, o, 2)).toHaveLength(2);
  });
  it('matches across stems and ignores stopwords between words', () => {
    const p = sharedPhrases('Reminders for the appointments', 'reminder of appointment');
    expect(p).toHaveLength(1);
    expect(p[0]!.tokens).toEqual(['reminder', 'appointment']);
  });
});

describe('phrase spans (what staff read)', () => {
  it('keeps the subject\'s own words, casing and stopwords', () => {
    const p = sharedPhrases('Need The Survey Tool, as it is.', 'survey tool');
    expect(p[0]!.span).toBe('Survey Tool');
    const q = sharedPhrases('We need to use the survey tool', 'need use survey tool');
    expect(q[0]!.span).toBe('need to use the survey tool');
  });
  it('shows the longest part when a run straddles a sentence end', () => {
    expect(sharedPhrases('Fix the lab. Results page loads slowly.', 'lab results page')[0]!.span).toBe('Results page');
  });
  it('trims to eight words at a word boundary with an ellipsis', () => {
    expect(trimSpan('one two three four five six seven eight nine ten')).toBe('one two three four five six seven eight…');
    expect(trimSpan('one two')).toBe('one two');
  });
  it('shows each phrase once (any casing), drops one inside a longer one, longest first, at most three', () => {
    const mk = (span: string) => ({ tokens: [], text: span, span });
    const shown = shownPhrases([mk('lab results'), mk('Scheduled medications'), mk('scheduled medications'), mk('inpatient nurses on scheduled medications'), mk('Lab Results'), mk('blood glucose'), mk('pager alerts')]);
    expect(shown).toEqual(['inpatient nurses on scheduled medications', 'lab results', 'blood glucose']);
  });
});
