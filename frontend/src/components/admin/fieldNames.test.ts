import { describe, expect, it } from 'vitest';
import { waitingSentence } from './fieldNames.ts';

describe('the words of a waiting change', () => {
  it('names fields as the screen does, and an emptied one says so', () => {
    expect(waitingSentence([{ op: 'update', collection: 'question', id: 'q', set: { shortLabel: 'Cost' }, clear: ['help'] }])).toBe('Your 2 changes were not saved: Short name (“Cost”), Why we ask, and an example (emptied).');
  });
  it('one change reads the same way, and an unlisted field is never shown as code', () => {
    expect(waitingSentence([{ op: 'update', collection: 'question', id: 'q', set: { label: 'A' } }])).toBe('Your change was not saved: Question (“A”).');
    expect(waitingSentence([{ op: 'update', collection: 'question', id: 'q', set: { decisionOutcome: true } as never }])).toBe('Your change was not saved: another setting.');
    expect(waitingSentence([{ op: 'setRequired', questionId: 'q', required: true }])).toBe('Your change was not saved: Must it be answered?');
  });
});
