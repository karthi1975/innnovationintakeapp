import type { AiSuggestion } from '@intake/shared/ports/ai';
import { describe, expect, it } from 'vitest';
import { toSuggestionResponse } from '../../src/usecases/ai/shared.ts';

const stored = (payload: unknown): AiSuggestion => ({ id: 's1', submissionId: 'sub1', jobId: 'j1', task: 'prefill', payload, verified: true });

describe('toSuggestionResponse: notStated', () => {
  it('returns notStated: true for an "Unsure: not stated" suggestion, with its empty quote', () => {
    const res = toSuggestionResponse(stored({ questionId: 'route.usesAI', value: 'unsure', quote: '', notStated: true }));
    expect(res).toMatchObject({ questionId: 'route.usesAI', proposedValue: 'unsure', quote: '', notStated: true, status: 'pending' });
  });

  it('carries a multi-select Unsure the same way', () => {
    const res = toSuggestionResponse(stored({ questionId: 'route.applicationKinds', value: { selected: ['unsure'] }, quote: '', notStated: true }));
    expect(res?.proposedValue).toEqual({ selected: ['unsure'] });
    expect(res?.notStated).toBe(true);
  });

  it('leaves the field out of an ordinary suggestion, so the response is as before', () => {
    const res = toSuggestionResponse(stored({ questionId: 'route.usesAI', value: 'yes', quote: 'we will use AI' }));
    expect(res).not.toBeNull();
    expect(res).not.toHaveProperty('notStated');
  });
});
