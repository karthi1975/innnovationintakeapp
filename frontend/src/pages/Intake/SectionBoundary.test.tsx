/**
 * F18: one failing part of the form (a suggestion card) does not take the form, and the answers typed in it, with it.
 */
import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

vi.mock('../../components/submission/AppAiSuggestionCard.tsx', () => ({
  AppAiSuggestionCard: () => {
    throw new Error('boom in a card');
  },
}));

let fake: FakeSubmissionApi;
let spy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  fake.uninstall();
  spy.mockRestore();
});

const sg = (): AiSuggestionResponse => ({ id: 's1', jobId: 'j1', task: 'prefill', questionId: 'basics.title', proposedValue: 'Medication robot', quote: 'A robot', status: 'pending' });

describe('a suggestion card that fails while drawing', () => {
  it('is replaced by a sentence; the form and its other questions stay', async () => {
    fake.addDraft({ 'basics.description': 'Already typed' }, 'd1');
    fake.ai.suggestions = [sg()];
    fake.ai.job = ['succeeded'];
    renderApp('/submissions/d1/edit?step=1');
    expect(await screen.findByText('The suggestion could not be shown.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /short title for your idea/i })).toBeInTheDocument();
    expect(screen.queryByText('Something went wrong on this page.')).toBeNull();
  });
});
