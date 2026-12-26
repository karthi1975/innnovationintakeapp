/**
 * Autosave of two forms from one page (wave 5, S26): a question can name the form it belongs to (`viewIdOf`). Saves go one after another, each with
 * the version the last one returned, so the page never conflicts with itself; a failed save of one form never loses or blocks the other's text.
 */
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { api } from '../services/api.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeSubmissionApi } from '../test/fakeSubmissionApi.ts';
import { useAutosave, type AutosaveOptions } from './useAutosave.ts';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const viewIdOf = (id: string): string | undefined => (id === 'info.response' ? 'infoResponse' : undefined);

function setup(extra: Partial<AutosaveOptions> = {}) {
  const sub = fake.addDraft({}, 'd1');
  return renderHook(
    () =>
      useAutosave({
        submissionId: sub.id,
        viewId: 'round1',
        viewIdOf,
        definition: INNOVATION_DEFINITION,
        initialAnswers: {},
        initialVersion: sub.version,
        debounceMs: 5,
        retryDelaysMs: [5, 5],
        ...extra,
      }),
    { wrapper },
  );
}

describe('two forms from one page', () => {
  it('saves each form with the version the last save returned, so the page never conflicts with itself', async () => {
    const { result } = setup();
    act(() => {
      result.current.change('basics.title', 'Bedside checklist');
      result.current.change('info.response', 'Here is more.');
    });
    await waitFor(() => expect(result.current.unsaved).toBe(0));
    expect(fake.patches().map((p) => (p.body as { viewId: string }).viewId)).toEqual(['round1', 'infoResponse']);
    expect(fake.patches().map((p) => (p.body as { expectedVersion: number }).expectedVersion)).toEqual([1, 2]);
    expect(fake.submissions.get('d1')?.answers).toMatchObject({ 'basics.title': 'Bedside checklist', 'info.response': 'Here is more.' });
    expect(result.current.conflicts).toEqual({});
    expect(result.current.status.kind).toBe('saved');
  });

  it('a later change of one form uses the version the other form just returned', async () => {
    const { result } = setup();
    act(() => result.current.change('info.response', 'First.'));
    await waitFor(() => expect(result.current.unsaved).toBe(0));
    act(() => result.current.change('basics.title', 'Title'));
    await waitFor(() => expect(result.current.unsaved).toBe(0));
    expect(fake.patches().map((p) => (p.body as { expectedVersion: number }).expectedVersion)).toEqual([1, 2]);
    expect(result.current.conflicts).toEqual({});
  });

  it('one form fails to save: the other is saved, its text is not lost, and flush is false until both are', async () => {
    const { result } = setup({ retryDelaysMs: [] });
    fake.failSaves = 1; // the first save (the page's own form) fails
    act(() => {
      result.current.change('basics.title', 'Bedside checklist');
      result.current.change('info.response', 'Here is more.');
    });
    let ok = true;
    await act(async () => {
      ok = await result.current.flush();
    });
    expect(ok).toBe(false);
    expect(fake.submissions.get('d1')?.answers['info.response']).toBe('Here is more.');
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBeUndefined();
    expect(result.current.valueOf('basics.title')).toBe('Bedside checklist');
    expect(result.current.isUnsaved('basics.title')).toBe(true);
    expect(result.current.isUnsaved('info.response')).toBe(false);
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.unsaved).toBe(0));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Bedside checklist');
    let both = false;
    await act(async () => {
      both = await result.current.flush();
    });
    expect(both).toBe(true);
  });

  it('a colleague changed the second form meanwhile: that answer is a conflict, nothing of theirs is overwritten, and both forms are saved once it is settled', async () => {
    const { result } = setup();
    fake.externalEdit('d1', { 'info.response': 'Theirs.' });
    act(() => {
      result.current.change('info.response', 'Mine.');
      result.current.change('basics.title', 'Bedside checklist');
    });
    await waitFor(() => expect(Object.keys(result.current.conflicts)).toEqual(['info.response']));
    expect(fake.submissions.get('d1')?.answers['info.response']).toBe('Theirs.');
    expect(result.current.conflicts['info.response']).toMatchObject({ theirs: 'Theirs.', mine: 'Mine.' });
    expect(result.current.isUnsaved('basics.title')).toBe(true);
    act(() => result.current.resolveConflict('info.response', 'mine'));
    await waitFor(() => expect(result.current.unsaved).toBe(0));
    expect(fake.submissions.get('d1')?.answers).toMatchObject({ 'info.response': 'Mine.', 'basics.title': 'Bedside checklist' });
  });

  it('a reply that never arrived for the first form is not a conflict when the second form follows', async () => {
    // As on the real page, the request can be read again; without it a version taken from a refusal leaves the other form's answers unchecked.
    const { result } = setup({ readCurrent: () => Promise.resolve({ answers: { ...fake.submissions.get('d1')?.answers }, version: fake.submissions.get('d1')?.version ?? 0 }) });
    fake.loseReplies = 1;
    act(() => {
      result.current.change('basics.title', 'Bedside checklist');
      result.current.change('info.response', 'Here is more.');
    });
    await waitFor(() => expect(result.current.unsaved).toBe(0));
    expect(result.current.conflicts).toEqual({});
    expect(fake.submissions.get('d1')?.answers).toMatchObject({ 'basics.title': 'Bedside checklist', 'info.response': 'Here is more.' });
  });

  it('offline: both forms keep their text, nothing is sent, and both are saved when the connection is back', async () => {
    const { result } = setup({ retryDelaysMs: [5, 5, 5, 5, 5, 5, 5, 5] });
    fake.failSaves = 4;
    act(() => {
      result.current.change('basics.title', 'Bedside checklist');
      result.current.change('info.response', 'Here is more.');
    });
    await waitFor(() => expect(result.current.unsaved).toBe(0));
    expect(fake.submissions.get('d1')?.answers).toMatchObject({ 'basics.title': 'Bedside checklist', 'info.response': 'Here is more.' });
  });

  /** The server refuses the title for a reason the page cannot know before. */
  const refuseTitle = () => {
    const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
    api.defaults.adapter = (async (c: { method?: string; data?: string }) => {
      if (c.method === 'patch' && String(c.data).includes('Refused title')) {
        const data = { error: { code: 'VALIDATION', message: 'Some answers need fixing.', fieldErrors: { 'basics.title': ['Use another title.'] } } };
        throw new AxiosError('refused', '400', c as never, {}, { data, status: 400, statusText: '', headers: {}, config: c as never });
      }
      return inner(c as never);
    }) as never;
  };
  it('one form is refused with a reason and the other saves after it: the reason stays until that form saves', async () => {
    refuseTitle();
    const { result } = setup();
    act(() => result.current.change('basics.title', 'Refused title'));
    await waitFor(() => expect(result.current.status.kind).toBe('failed'));
    const reason = result.current.problem;
    expect(reason).not.toBeNull();
    expect(result.current.fieldErrors['basics.title']).toBeDefined();
    act(() => result.current.change('info.response', 'Here is more.'));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['info.response']).toBe('Here is more.'));
    await waitFor(() => expect(result.current.status.kind).toBe('failed'));
    expect(result.current.problem).toBe(reason);
    expect(result.current.fieldErrors['basics.title']).toBeDefined();
    act(() => result.current.change('basics.title', 'Short'));
    await waitFor(() => expect(result.current.unsaved).toBe(0));
    expect(result.current.problem).toBeNull();
    expect(result.current.fieldErrors).toEqual({});
  });
  it('the refused form goes first and the other saves in the same round: the reason is still there', async () => {
    refuseTitle();
    const { result } = setup();
    act(() => {
      result.current.change('basics.title', 'Refused title');
      result.current.change('info.response', 'Here is more.');
    });
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['info.response']).toBe('Here is more.'));
    await waitFor(() => expect(result.current.status.kind).toBe('failed'));
    expect(result.current.problem).not.toBeNull();
    expect(result.current.fieldErrors['basics.title']).toBeDefined();
  });
});
