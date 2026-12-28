import { describe, expect, it } from 'vitest';
import { mergeSaved, noteWords, ownSaved, setChoice, startOf } from './savedMerge.ts';

const start = () =>
  startOf({ 'gov.body': 'eac', 'gov.decision': undefined, 'gov.date': '2026-12-20' }, { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-10-01' });

describe('mergeSaved', () => {
  it('nothing saved differently: nothing changes (an old outcome of a reopened request is never the starting choice)', () => {
    const s = start();
    expect(mergeSaved(s, { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-10-01' }, false)).toEqual(s);
  });
  it('an unchanged field takes the saved value and its baseline; the prefilled date counts as unchanged', () => {
    const m = mergeSaved(start(), { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-11-05' }, false);
    expect(m.values['gov.date']).toBe('2026-11-05');
    expect(m.baseline['gov.date']).toBe('2026-11-05');
    expect(m.notes).toEqual([{ id: 'gov.date', kind: 'taken', value: '2026-11-05' }]);
  });
  it('a date the person set counts as changed even when it equals the prefilled one: kept, and noted when different from the saved one', () => {
    const m = mergeSaved(start(), { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-11-05' }, true);
    expect(m.values['gov.date']).toBe('2026-12-20');
    expect(m.notes).toEqual([{ id: 'gov.date', kind: 'theirs', value: '2026-11-05' }]);
  });
  it('a changed field keeps the choice; a saved value equal to it says nothing', () => {
    const chosen = setChoice(start(), 'gov.decision', 'declined');
    expect(mergeSaved(chosen, { 'gov.body': 'eac', 'gov.decision': 'declined', 'gov.date': '2026-10-01' }, false).notes).toEqual([]);
    const m = mergeSaved(chosen, { 'gov.body': 'eac', 'gov.decision': 'deferred', 'gov.date': '2026-10-01' }, false);
    expect(m.values['gov.decision']).toBe('declined');
    expect(m.notes).toEqual([{ id: 'gov.decision', kind: 'theirs', value: 'deferred' }]);
  });
  it("the person's own save is not a colleague's", () => {
    const own = ownSaved(setChoice(start(), 'gov.decision', 'declined'), { 'gov.decision': 'declined' });
    const later = setChoice(own, 'gov.decision', 'deferred');
    expect(mergeSaved(later, { 'gov.body': 'eac', 'gov.decision': 'declined', 'gov.date': '2026-10-01' }, false).notes).toEqual([]);
  });
  it('changing the field takes its note away; a second merge replaces the note of that field', () => {
    const chosen = setChoice(start(), 'gov.decision', 'declined');
    const m = mergeSaved(chosen, { 'gov.body': 'eac', 'gov.decision': 'deferred', 'gov.date': '2026-10-01' }, false);
    expect(setChoice(m, 'gov.decision', 'approved').notes).toEqual([]);
    expect(mergeSaved(m, { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-10-01' }, false).notes).toEqual([
      { id: 'gov.decision', kind: 'theirs', value: 'approved' },
    ]);
  });
});

describe('a value cleared meanwhile', () => {
  const saved = { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-10-01' };
  const cleared = { ...saved, 'gov.decision': undefined };
  it('a field they changed keeps their choice and says nothing in words', () => {
    const m = mergeSaved(setChoice(start(), 'gov.decision', 'declined'), cleared, false);
    expect(m.values['gov.decision']).toBe('declined');
    expect(
      noteWords(
        {
          questions: [
            { id: 'gov.decision', label: 'D', type: 'singleChoice', options: [{ id: 'approved', label: 'Approved' }], groups: [], sectionId: 'g', required: true, source: '' },
          ],
          views: [{ id: 'v', questionIds: ['gov.decision'] }],
        } as never,
        'v',
        m,
      ),
    ).toEqual({ beside: {}, updated: null });
  });
  it('an untouched field becomes empty, with no line', () => {
    const m = mergeSaved(start(), cleared, false);
    expect(m.values['gov.decision']).toBeUndefined();
    expect(m.notes).toEqual([]);
  });
});

describe('noteWords', () => {
  const definition = {
    questions: [
      {
        id: 'gov.decision',
        label: 'What was the decision?',
        type: 'singleChoice',
        options: [{ id: 'approved', label: 'Approved' }],
        groups: [],
        sectionId: 'g',
        required: true,
        source: '',
      },
    ],
    views: [{ id: 'v', questionIds: ['gov.decision'] }],
  } as never;
  it('uses the question labels and option words, never a code value', () => {
    const w = noteWords(definition, 'v', { ...start(), values: { 'gov.decision': undefined }, notes: [{ id: 'gov.decision', kind: 'theirs', value: 'approved' }] });
    expect(w.beside['gov.decision']).toBe('Saved since you opened this page: Approved. Your choice is kept, and recording replaces what was saved.');
    expect(w.updated).toBeNull();
  });
});
