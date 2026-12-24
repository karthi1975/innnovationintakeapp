import type { Question } from '@intake/shared/definitions/types';
import { describe, expect, it } from 'vitest';
import { formatAnswer } from './registry.ts';

describe('a date typed as a date, shown as an answer', () => {
  const q = { id: 'gov.date', type: 'date', label: 'Date of the decision' } as unknown as Question;
  it('reads as words, with the year, the same as the requester page', () => {
    expect(formatAnswer(q, '2026-12-24')).toBe('December 24, 2026');
  });
  it('keeps what is not a date as it was typed', () => {
    expect(formatAnswer(q, 'next week')).toBe('next week');
  });
});
