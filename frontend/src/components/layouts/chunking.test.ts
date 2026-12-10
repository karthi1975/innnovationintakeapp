import type { Question } from '@intake/shared/definitions/types';
import { describe, expect, it } from 'vitest';
import { stepName } from './chunking.ts';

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
