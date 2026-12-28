import { describe, expect, it } from 'vitest';
import { mergeSaved, noteWords, ownSaved, setChoice, startOf } from './savedMerge.ts';

const plain = { questions: [], views: [], workflow: { transitions: [] } } as never; // no conditional questions
const start = () =>
  startOf({ 'gov.body': 'eac', 'gov.decision': undefined, 'gov.date': '2026-12-20' }, { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-10-01' });

describe('mergeSaved', () => {
  it('nothing saved differently: nothing changes (an old outcome of a reopened request is never the starting choice)', () => {
    const s = start();
    expect(mergeSaved(s, { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-10-01' }, false, plain)).toEqual(s);
  });
  it('an unchanged field takes the saved value and its baseline; the prefilled date counts as unchanged', () => {
    const m = mergeSaved(start(), { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-11-05' }, false, plain);
    expect(m.values['gov.date']).toBe('2026-11-05');
    expect(m.baseline['gov.date']).toBe('2026-11-05');
    expect(m.notes).toEqual([{ id: 'gov.date', kind: 'taken', value: '2026-11-05' }]);
  });
  it('a date the person set counts as changed even when it equals the prefilled one: kept, and noted when different from the saved one', () => {
    const m = mergeSaved(start(), { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-11-05' }, true, plain);
    expect(m.values['gov.date']).toBe('2026-12-20');
    expect(m.notes).toEqual([{ id: 'gov.date', kind: 'theirs', value: '2026-11-05' }]);
  });
  it('a changed field keeps the choice; a saved value equal to it says nothing', () => {
    const chosen = setChoice(start(), 'gov.decision', 'declined');
    expect(mergeSaved(chosen, { 'gov.body': 'eac', 'gov.decision': 'declined', 'gov.date': '2026-10-01' }, false, plain).notes).toEqual([]);
    const m = mergeSaved(chosen, { 'gov.body': 'eac', 'gov.decision': 'deferred', 'gov.date': '2026-10-01' }, false, plain);
    expect(m.values['gov.decision']).toBe('declined');
    expect(m.notes).toEqual([{ id: 'gov.decision', kind: 'theirs', value: 'deferred' }]);
  });
  it("the person's own save is not a colleague's", () => {
    const own = ownSaved(setChoice(start(), 'gov.decision', 'declined'), { 'gov.decision': 'declined' });
    const later = setChoice(own, 'gov.decision', 'deferred');
    expect(mergeSaved(later, { 'gov.body': 'eac', 'gov.decision': 'declined', 'gov.date': '2026-10-01' }, false, plain).notes).toEqual([]);
  });
  it('changing the field takes its note away; a second merge replaces the note of that field', () => {
    const chosen = setChoice(start(), 'gov.decision', 'declined');
    const m = mergeSaved(chosen, { 'gov.body': 'eac', 'gov.decision': 'deferred', 'gov.date': '2026-10-01' }, false, plain);
    expect(setChoice(m, 'gov.decision', 'approved').notes).toEqual([]);
    expect(mergeSaved(m, { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-10-01' }, false, plain).notes).toEqual([
      { id: 'gov.decision', kind: 'theirs', value: 'approved' },
    ]);
  });
});

describe('a value cleared meanwhile', () => {
  const saved = { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-10-01' };
  const cleared = { ...saved, 'gov.decision': undefined };
  it('a field they changed keeps their choice and says nothing in words', () => {
    const m = mergeSaved(setChoice(start(), 'gov.decision', 'declined'), cleared, false, plain);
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
    const m = mergeSaved(start(), cleared, false, plain);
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

/** A conditional question: "Conditions" is asked only for EAC. */
const q = (id: string, label: string, extra: object = {}) => ({
  id,
  label,
  type: 'singleChoice',
  options: [
    { id: 'dec', label: 'DEC' },
    { id: 'eac', label: 'EAC' },
  ],
  groups: [],
  sectionId: 'g',
  required: false,
  source: '',
  ...extra,
});
const cond = {
  questions: [
    q('gov.body', 'Body'),
    { ...q('gov.cond', 'Conditions', { type: 'shortText', options: undefined }), visibleWhen: { eq: [{ answer: 'gov.body' }, 'eac'] } },
    q('gov.other', 'Other'),
  ],
  views: [{ id: 'governanceDecision', questionIds: ['gov.body', 'gov.cond', 'gov.other'] }],
  workflow: { transitions: [] },
} as never;
const condStart = () => startOf({ 'gov.body': 'eac', 'gov.cond': undefined, 'gov.other': undefined }, { 'gov.body': 'eac' });

describe('R2: a taken value never hides what the person typed', () => {
  it('an untouched field that would hide a changed, shown question is not taken: kept, with the "kept" note, and treated as changed from then on', () => {
    const typed = setChoice(condStart(), 'gov.cond', 'my words');
    const m = mergeSaved(typed, { 'gov.body': 'dec' }, false, cond);
    expect(m.values['gov.body']).toBe('eac');
    expect(m.values['gov.cond']).toBe('my words');
    expect(m.notes).toEqual([{ id: 'gov.body', kind: 'kept', value: 'dec' }]);
    expect(m.baseline['gov.body']).toBe('dec'); // no longer "untouched": a later read cannot flip it silently
    expect(noteWords(cond, 'governanceDecision', m).beside['gov.body']).toBe(
      'Saved since you opened this page: DEC. EAC is kept here, because changing it would hide what you typed. Recording replaces what was saved.',
    );
    const again = mergeSaved(m, { 'gov.body': 'dec', 'gov.other': 'dec' }, false, cond);
    expect(again.values['gov.body']).toBe('eac');
  });
  it('a value that hides nothing the person changed is taken; several moving at once are decided in question order', () => {
    const typed = setChoice(condStart(), 'gov.other', 'eac');
    const m = mergeSaved(typed, { 'gov.body': 'dec', 'gov.cond': 'theirs' }, false, cond);
    expect(m.values['gov.body']).toBe('dec'); // gov.cond is not changed by the person, so hiding it is fine
    expect(m.values['gov.other']).toBe('eac');
  });
});

describe('L1: no "Updated" line when the field already showed the saved value', () => {
  it('baseline and saved still move', () => {
    const m = mergeSaved(start(), { 'gov.body': 'eac', 'gov.decision': undefined, 'gov.date': '2026-12-20' }, false, plain);
    expect(m.notes).toEqual([]);
    expect(m.saved['gov.date']).toBe('2026-12-20');
  });
});

describe('R1: an own save drops the notes of what it sent', () => {
  it('theirs notes of the sent questions go; others stay', () => {
    const m = mergeSaved(
      setChoice(setChoice(start(), 'gov.decision', 'declined'), 'gov.body', 'dec'),
      { 'gov.body': 'tisg', 'gov.decision': 'deferred', 'gov.date': '2026-10-01' },
      false,
      plain,
    );
    expect(m.notes).toHaveLength(2);
    expect(ownSaved(m, { 'gov.decision': 'declined' }).notes.map((n) => n.id)).toEqual(['gov.body']);
  });
});
