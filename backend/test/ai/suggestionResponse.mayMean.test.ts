import type { AiSuggestion } from '@intake/shared/ports/ai';
import { describe, expect, it } from 'vitest';
import { toSuggestionResponse } from '../../src/usecases/ai/shared.ts';

const stored = (payload: unknown): AiSuggestion => ({ id: 's1', submissionId: 'sub1', jobId: 'j1', task: 'prefill', payload, verified: true });

describe('toSuggestionResponse: mayMean', () => {
  it('carries what the words may mean with its quote, on an Unsure suggestion that is not "not stated"', () => {
    const res = toSuggestionResponse(stored({ questionId: 'route.usesAI', value: 'unsure', quote: '', mayMean: { value: 'no', quote: 'No artificial intelligence is involved' } }));
    expect(res).toMatchObject({ questionId: 'route.usesAI', proposedValue: 'unsure', quote: '', status: 'pending', mayMean: { value: 'no', quote: 'No artificial intelligence is involved' } });
    expect(res).not.toHaveProperty('notStated');
  });

  it('carries a multiple-choice value as an answer', () => {
    const res = toSuggestionResponse(stored({ questionId: 'route.applicationKinds', value: { selected: ['unsure'] }, quote: '', mayMean: { value: { selected: ['other'] }, quote: 'a small change' } }));
    expect(res?.mayMean).toEqual({ value: { selected: ['other'] }, quote: 'a small change' });
  });

  it('leaves the field out of every other suggestion, and ignores a malformed one', () => {
    expect(toSuggestionResponse(stored({ questionId: 'route.usesAI', value: 'yes', quote: 'we will use AI' }))).not.toHaveProperty('mayMean');
    expect(toSuggestionResponse(stored({ questionId: 'route.usesAI', value: 'unsure', quote: '', notStated: true }))).not.toHaveProperty('mayMean');
    expect(toSuggestionResponse(stored({ questionId: 'route.usesAI', value: 'unsure', quote: '', mayMean: 'no' }))).not.toHaveProperty('mayMean');
  });
});
