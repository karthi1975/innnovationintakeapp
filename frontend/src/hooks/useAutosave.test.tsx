import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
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

const statuses: string[] = [];
function setup(extra: Partial<AutosaveOptions> = {}) {
  statuses.length = 0;
  const sub = fake.addDraft({}, 'd1');
  return renderHook(
    () => {
      const r = useAutosave({
        submissionId: sub.id,
        viewId: 'round1',
        definition: INNOVATION_DEFINITION,
        initialAnswers: {},
        initialVersion: sub.version,
        debounceMs: 5,
        retryDelaysMs: [5, 5, 5],
        ...extra,
      });
      const st = r.status;
      statuses.push(st.kind === 'retrying' ? `retrying ${st.attempt} of ${st.of}` : st.kind);
      return r;
    },
    { wrapper },
  );
}

describe('useAutosave', () => {
  it('saves a changed answer after a pause, with the version, and says Saved', async () => {
    const { result } = setup();
    act(() => result.current.change('basics.title', 'Bedside checklist'));
    expect(result.current.unsaved).toBe(1);
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(fake.patches()).toHaveLength(1);
    expect(fake.patches()[0]?.body).toEqual({ viewId: 'round1', answers: { 'basics.title': 'Bedside checklist' }, expectedVersion: 1 });
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Bedside checklist');
    expect(result.current.unsaved).toBe(0);
    const s = result.current.status;
    expect(s.kind === 'saved' && /\d{1,2}:\d{2}/.test(s.at)).toBe(true);
  });

  it('shows Saving… while a save is in flight and never overlaps two saves', async () => {
    let release = (): void => undefined;
    fake.hold = new Promise<void>((r) => (release = r));
    const { result } = setup();
    act(() => result.current.change('basics.title', 'A'));
    await waitFor(() => expect(result.current.status.kind).toBe('saving'));
    act(() => result.current.change('basics.title', 'AB'));
    await new Promise((r) => setTimeout(r, 30));
    expect(fake.patches()).toHaveLength(1);
    release();
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(fake.patches()).toHaveLength(2);
    expect(fake.patches()[1]?.body).toMatchObject({ answers: { 'basics.title': 'AB' }, expectedVersion: 2 });
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('AB');
  });

  it('keeps the answer in memory, shows "Not saved. Trying again" with the count, and recovers', async () => {
    fake.failSaves = 2;
    const { result } = setup();
    act(() => result.current.change('basics.title', 'Kept'));
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(statuses).toContain('retrying 1 of 3');
    expect(statuses).toContain('retrying 2 of 3');
    expect(statuses.indexOf('saving')).toBeLessThan(statuses.indexOf('retrying 1 of 3'));
    expect(result.current.answers['basics.title']).toBe('Kept');
    expect(fake.patches()).toHaveLength(3);
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Kept');
  });

  it('stops after the retries, says Not saved, and Try again recovers', async () => {
    fake.failSaves = Infinity;
    const { result } = setup();
    act(() => result.current.change('basics.title', 'Still here'));
    await waitFor(() => expect(result.current.status.kind).toBe('failed'));
    expect(result.current.unsaved).toBe(1);
    expect(result.current.answers['basics.title']).toBe('Still here');
    fake.failSaves = 0;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Still here');
  });

  it('flush saves now and says whether everything is saved', async () => {
    const { result } = setup({ debounceMs: 10_000 });
    act(() => result.current.change('basics.title', 'Now'));
    let ok = false;
    await act(async () => {
      ok = await result.current.flush();
    });
    expect(ok).toBe(true);
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Now');
    fake.failSaves = Infinity;
    act(() => result.current.change('basics.title', 'Then'));
    await act(async () => {
      ok = await result.current.flush();
    });
    expect(ok).toBe(false);
  });

  it('does not send an answer the form would reject, and keeps it', async () => {
    const { result } = setup();
    act(() => {
      result.current.change('basics.title', 'Fine');
      result.current.change('strat.sponsor', 'not a person');
    });
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(fake.patches()[0]?.body).toMatchObject({ answers: { 'basics.title': 'Fine' } });
    expect(result.current.answers['strat.sponsor']).toBe('not a person');
  });

  it('on a version conflict offers theirs or mine, and each choice resolves correctly', async () => {
    const { result } = setup();
    fake.externalEdit('d1', { 'basics.title': 'Their title' });
    act(() => result.current.change('basics.title', 'My title'));
    await waitFor(() => expect(result.current.conflicts['basics.title']).toBeDefined());
    expect(result.current.conflicts['basics.title']).toEqual({ theirs: 'Their title', mine: 'My title' });
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Their title');
    act(() => result.current.resolveConflict('basics.title', 'mine'));
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(result.current.conflicts).toEqual({});
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('My title');
    expect(fake.patches().at(-1)?.body).toMatchObject({ expectedVersion: 2 });
  });

  it('keeping theirs puts their answer in the form and sends nothing more', async () => {
    const { result } = setup();
    fake.externalEdit('d1', { 'basics.title': 'Their title' });
    act(() => result.current.change('basics.title', 'My title'));
    await waitFor(() => expect(result.current.conflicts['basics.title']).toBeDefined());
    const before = fake.patches().length;
    act(() => result.current.resolveConflict('basics.title', 'theirs'));
    expect(result.current.answers['basics.title']).toBe('Their title');
    expect(result.current.unsaved).toBe(0);
    await new Promise((r) => setTimeout(r, 30));
    expect(fake.patches()).toHaveLength(before);
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Their title');
  });

  it('a stale version with the same value is not a conflict: it adopts the version and saves', async () => {
    const { result } = setup();
    fake.externalEdit('d1', { 'basics.description': 'x' });
    act(() => result.current.change('basics.title', 'Mine'));
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(result.current.conflicts).toEqual({});
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Mine');
  });
});
