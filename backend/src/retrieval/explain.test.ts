import { describe, expect, it } from 'vitest';
import { buildStats } from './bm25.ts';
import { explain, firstSentence, MEANING_LABEL } from './explain.ts';
import { termCounts } from './indexText.ts';

const stats = (texts: string[]) => buildStats(texts.map((t, i) => ({ id: String(i), ...termCounts({ text: t, title: '' }) })));

describe('firstSentence', () => {
  it('takes the first sentence and cuts to 200 characters', () => {
    expect(firstSentence('One thing. Another thing.')).toBe('One thing.');
    expect(firstSentence('word '.repeat(100)).length).toBeLessThanOrEqual(200);
  });
});

describe('explain', () => {
  const others = ['alpha beta gamma delta', 'unrelated garage lighting', 'something else entirely', 'filler words here'];

  it('prefers shared phrases, as the subject wrote them', () => {
    const e = explain({ subjectText: 'Badge printers needed', otherText: 'We use badge printer units', stats: stats(others), meaningMatched: false });
    expect(e).toMatchObject({ kind: 'phrases' });
    expect(e?.kind === 'phrases' && e.phrases[0]).toBe('Badge printers');
  });

  it('falls back to two or more shared rare words when there is no phrase', () => {
    const s = stats(['zorbex common', 'common words', 'common text', 'common more']);
    const e = explain({ subjectText: 'zorbex then common then quillon', otherText: 'quillon, and zorbex too, plus common', stats: s, meaningMatched: false });
    expect(e).toEqual({ kind: 'rareWords', words: expect.arrayContaining(['zorbex']) });
    expect(e?.kind === 'rareWords' && e.words).not.toContain('common');
  });

  it('does not accept a single shared rare word, nor a shared common word', () => {
    const s = stats(['zorbex common', 'common words', 'common text', 'common more']);
    expect(explain({ subjectText: 'zorbex alone', otherText: 'zorbex there', stats: s, meaningMatched: false })).toBeUndefined();
  });

  it('shows two excerpts labelled as similar in meaning for a meaning match without shared words', () => {
    const e = explain({
      subjectText: 'x', otherText: 'y', stats: stats(others), meaningMatched: true,
      subjectProblem: 'Patients forget visits. They miss them.', otherProblem: 'No-shows are common. Fix it.',
    });
    expect(e).toEqual({ kind: 'meaning', label: MEANING_LABEL, subjectExcerpt: 'Patients forget visits.', otherExcerpt: 'No-shows are common.' });
  });

  it('gives nothing when the match is by words only and no words are shared enough', () => {
    expect(explain({ subjectText: 'alpha', otherText: 'omega', stats: stats(others), meaningMatched: false })).toBeUndefined();
  });

  it('shows a phrase as the exact words of the subject text: original casing and stopwords, cut to 8 words', () => {
    const subject = 'The People Team need to use the survey tool we already have, set up as it is today.';
    const other = 'people team need use survey tool already set today';
    const e = explain({ subjectText: subject, otherText: other, stats: stats(others), meaningMatched: false });
    expect(e).toEqual({ kind: 'phrases', phrases: ['People Team need to use the survey tool…'] });
  });

  it('never shows words that only the other text has', () => {
    const e = explain({ subjectText: 'Please buy badge printers for reception', otherText: 'Zorbex badge printers replacement for the lobby', stats: stats(others), meaningMatched: false });
    expect(e).toEqual({ kind: 'phrases', phrases: ['badge printers'] });
  });

  it('lists a repeated phrase once, drops a phrase inside a longer one, longest first, at most three', () => {
    const subject = 'Scheduled medications for inpatient nurses. Scheduled medications again. Lab results, lab results and lab results. Inpatient nurses on scheduled medications daily.';
    const other = 'scheduled medications inpatient nurses. lab results. scheduled medications. inpatient nurses scheduled medications daily. lab results lab results. blood glucose targets. renal dosing charts. pager alerts.';
    const e = explain({ subjectText: subject, otherText: other, stats: stats(others), meaningMatched: false });
    expect(e?.kind).toBe('phrases');
    const shown = e?.kind === 'phrases' ? e.phrases : [];
    expect(shown.length).toBeLessThanOrEqual(3);
    expect(new Set(shown.map((p) => p.toLowerCase())).size).toBe(shown.length);
    for (const a of shown) for (const b of shown) if (a !== b) expect(b.toLowerCase().includes(a.toLowerCase())).toBe(false);
    const counts = shown.map((p) => p.split(' ').length);
    expect(counts).toEqual([...counts].sort((x, y) => y - x));
  });

  it('a meaning-only match never shows single rare words; it shows the meaning excerpts', () => {
    const s = stats(['zorbex common', 'common words', 'common text', 'common more']);
    const input = { subjectText: 'zorbex then quillon', otherText: 'quillon, and zorbex too', stats: s, subjectProblem: 'Subject problem.', otherProblem: 'Other problem.' };
    expect(explain({ ...input, meaningMatched: true, wordsMatched: false })).toMatchObject({ kind: 'meaning', label: MEANING_LABEL, subjectExcerpt: 'Subject problem.', otherExcerpt: 'Other problem.' });
  });

  it('rare words must have at least four letters', () => {
    const s = stats(['webai common', 'common words', 'common text', 'common more']);
    const e = explain({ subjectText: 'ai then web then webai', otherText: 'web and ai and webai', stats: s, meaningMatched: false });
    expect(e).toBeUndefined();
  });
});
