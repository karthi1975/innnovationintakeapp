import type { Question } from '@intake/shared/definitions/types';
import { describe, expect, it } from 'vitest';
import { pageName, pageNote, stepLabel, stepName } from './chunking.ts';

const base: Question = { id: 'basics.title', sectionId: 's', label: 'What is a short title for your idea, in a few words?', type: 'shortText', groups: [1] };

describe('stepName: the step bar name', () => {
  it('uses the first question shortLabel when the definition has one', () => {
    const withShort = { ...base, shortLabel: 'Title' } as Question;
    expect(stepName([withShort])).toEqual({ name: 'Title', full: base.label });
  });
  it('falls back to the truncated label when there is none, or it is blank', () => {
    expect(stepName([base]).name).toBe('What is a short title for…');
    expect(stepName([{ ...base, shortLabel: '  ' } as Question]).name).toBe('What is a short title for…');
  });
});

describe('stepLabel: a step is never half a question', () => {
  it('is the short name when there is one, or the label when it is short enough', () => {
    expect(stepLabel([{ ...base, shortLabel: 'Title' } as Question])).toBe('Title');
    expect(stepLabel([{ ...base, label: 'Sponsor?' }])).toBe('Sponsor');
  });
  it('is the whole label, not the cut one with an ellipsis, when there is no short name', () => {
    expect(stepLabel([base])).toBe(base.label);
  });
});

describe('pageName and pageNote: the view names its pages and says a note once', () => {
  const inGroup = { ...base, pageGroup: 'about', shortLabel: 'Title' } as Question;
  it('uses the view\'s name for the page group, else the first question\'s', () => {
    expect(pageName([inGroup], { about: 'Your request' })).toEqual({ name: 'Your request', full: 'Your request' });
    expect(pageName([inGroup], { other: 'Other' }).name).toBe('Title');
    expect(pageName([inGroup]).name).toBe('Title');
    expect(pageName([base], { about: 'Your request' }).name).toBe(base.label);
  });
  it('gives the note of the page group, or nothing', () => {
    expect(pageNote([inGroup], { about: 'Say it once.' })).toBe('Say it once.');
    expect(pageNote([inGroup], { other: 'x' })).toBeUndefined();
    expect(pageNote([inGroup])).toBeUndefined();
    expect(pageNote([base], { about: 'x' })).toBeUndefined();
  });
});
