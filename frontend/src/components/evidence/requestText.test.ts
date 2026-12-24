import { describe, expect, it } from 'vitest';
import { contextAround, locatePlace, type RequestAnswer } from './requestText.ts';

const a = (questionId: string, label: string, text: string, extra: Partial<RequestAnswer> = {}): RequestAnswer => ({ questionId, label, text, ...extra });

const ANSWERS: RequestAnswer[] = [
  a('q.problem', 'What problem are you solving?', 'Nurses spend hours phoning patients every week.'),
  a('q.phi', 'Does it use patient data?', 'Yes'),
  a('q.cloud', 'Is it in the cloud?', 'Yes'),
  a('q.vendor', 'Is a vendor involved?', 'Yes, describe: Acme'),
  a('q.owner', 'Who owns it?', 'Nurses spend hours phoning patients', { aiExcluded: true }),
  a('q.empty', 'Anything else?', ''),
];

describe('locatePlace', () => {
  it('finds the words in the answer the stored id names', () => {
    const p = locatePlace(ANSWERS, { quote: 'spend hours phoning', questionId: 'q.problem' });
    expect(p).toEqual({ kind: 'here', questionId: 'q.problem', label: 'What problem are you solving?', text: 'Nurses spend hours phoning patients every week.', range: { start: 7, end: 26 }, otherCount: 0 });
  });

  it('with no id, uses the one answer whose question has that label', () => {
    const p = locatePlace(ANSWERS, { quote: 'Yes', label: 'Is it in the cloud?' });
    expect(p).toMatchObject({ kind: 'here', questionId: 'q.cloud' });
  });

  it('with no id and no label, takes the first answer in reading order and says how many others hold the words', () => {
    const p = locatePlace(ANSWERS, { quote: 'Yes' });
    expect(p).toMatchObject({ kind: 'here', questionId: 'q.phi', otherCount: 2 });
  });

  it('opens the stored answer when the same words are in three answers, and counts the other two', () => {
    const p = locatePlace(ANSWERS, { quote: 'yes', questionId: 'q.cloud' });
    expect(p).toMatchObject({ kind: 'here', questionId: 'q.cloud', otherCount: 2 });
  });

  it('skips answers the AI never reads, when looking and when counting', () => {
    const p = locatePlace(ANSWERS, { quote: 'phoning patients' });
    expect(p).toMatchObject({ kind: 'here', questionId: 'q.problem', otherCount: 0 });
    const only = locatePlace([ANSWERS[4] as RequestAnswer], { quote: 'phoning patients' });
    expect(only).toEqual({ kind: 'gone' });
  });

  it('falls back to the other answers when the named one no longer holds the words', () => {
    const p = locatePlace(ANSWERS, { quote: 'phoning patients', questionId: 'q.phi' });
    expect(p).toMatchObject({ kind: 'here', questionId: 'q.problem' });
  });

  it('falls back to the other answers when the label is on two questions', () => {
    const twice = [a('x1', 'Same', 'nothing'), a('x2', 'Same', 'the words'), a('x3', 'Other', 'the words')];
    expect(locatePlace(twice, { quote: 'the words', label: 'Same' })).toMatchObject({ questionId: 'x2', otherCount: 1 });
  });

  it('says notShown when the id names a question this page does not show', () => {
    expect(locatePlace(ANSWERS, { quote: 'Yes', questionId: 'q.nowhere' })).toEqual({ kind: 'notShown' });
  });

  it('says gone when the words are in no answer, and for an unanswered question', () => {
    expect(locatePlace(ANSWERS, { quote: 'a sentence nobody wrote', questionId: 'q.problem' })).toEqual({ kind: 'gone' });
    expect(locatePlace(ANSWERS, { quote: 'whatever it said', questionId: 'q.empty' })).toEqual({ kind: 'gone' });
    expect(locatePlace([], { quote: 'abc' })).toEqual({ kind: 'gone' });
  });

  it('says gone for a quote that is too short, as the server does', () => {
    expect(locatePlace(ANSWERS, { quote: 'ye', questionId: 'q.phi' })).toEqual({ kind: 'gone' });
    expect(locatePlace(ANSWERS, { quote: '   ' })).toEqual({ kind: 'gone' });
  });

  it("marks the whole answer when the words are only in the server's form of the answer", () => {
    const shown = [a('q.money', 'Budget?', '$1,500 to $2,000', { serverText: 'Budget is $1,500 – $2,000' })];
    expect(locatePlace(shown, { quote: 'is $1,500 – $2,000', questionId: 'q.money' })).toEqual({ kind: 'here', questionId: 'q.money', label: 'Budget?', text: '$1,500 to $2,000', range: 'whole', otherCount: 0 });
  });

  it('prefers the text on screen over the server form', () => {
    const shown = [a('q.m', 'Budget?', 'about $1,500 a year', { serverText: '$1,500 a year about' })];
    expect(locatePlace(shown, { quote: '$1,500 a year', questionId: 'q.m' })).toMatchObject({ range: { start: 6, end: 19 } });
  });

  it('matches curly quotes and line breaks as the server did', () => {
    const shown = [a('q.s', 'Story', 'It is \u201Cslow\u201D\nand costly')];
    const p = locatePlace(shown, { quote: 'is "slow" and costly' });
    expect(p).toMatchObject({ kind: 'here', range: { start: 3, end: 23 } });
  });
});

describe('locatePlace: a whole answer', () => {
  const answers: RequestAnswer[] = [{ questionId: 'q1', label: 'New agreement', text: 'No' }, { questionId: 'q2', label: 'Other', text: '' }];
  it('marks a short answer whole when asked by its question, whatever its length', () => {
    expect(locatePlace(answers, { quote: 'No', questionId: 'q1', whole: true })).toMatchObject({ kind: 'here', questionId: 'q1', range: 'whole', text: 'No' });
  });
  it('is gone when that answer has no text, and not shown when the page does not show the question', () => {
    expect(locatePlace(answers, { quote: 'x', questionId: 'q2', whole: true })).toEqual({ kind: 'gone' });
    expect(locatePlace(answers, { quote: 'x', questionId: 'zz', whole: true })).toEqual({ kind: 'notShown' });
  });
  it('without `whole`, a short quote still cannot be searched', () => {
    expect(locatePlace(answers, { quote: 'No', questionId: 'q1' })).toEqual({ kind: 'gone' });
  });
});

describe('contextAround', () => {
  it('returns short text whole', () => {
    expect(contextAround('short answer', { start: 0, end: 5 })).toBe('short answer');
  });

  it('keeps the words and at most 300 characters around them, with ellipses where it cut', () => {
    const text = `${'a '.repeat(400)}THE WORDS${' b'.repeat(400)}`;
    const start = text.indexOf('THE');
    const out = contextAround(text, { start, end: start + 9 });
    expect(out).toContain('THE WORDS');
    expect(out.length).toBeLessThanOrEqual(302);
    expect(out.startsWith('\u2026')).toBe(true);
    expect(out.endsWith('\u2026')).toBe(true);
  });

  it("starts the text for 'whole'", () => {
    const out = contextAround('x'.repeat(500), 'whole');
    expect(out.length).toBeLessThanOrEqual(301);
    expect(out.endsWith('\u2026')).toBe(true);
  });
});
