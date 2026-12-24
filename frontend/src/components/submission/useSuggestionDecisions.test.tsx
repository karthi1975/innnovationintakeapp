/**
 * What a person does with an AI suggestion, without losing what they typed (QA-full-review W3, W8, M2).
 * Each test failed before its fix.
 */
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { AxiosError } from 'axios';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutosave } from '../../hooks/useAutosave.ts';
import type { AiBatchResult, AiSuggestion } from '../../services/aiService.ts';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { useSuggestionDecisions } from './useSuggestionDecisions.ts';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const suggestion = (id: string, questionId: string, value: AnswerValue): AiSuggestion => ({ id, questionId, value, quote: 'from the idea', status: 'proposed' });

interface Setup {
  answers?: Record<string, AnswerValue>;
  suggestions: AiSuggestion[];
  onDecide?: (input: { decision: string; replaceExisting?: boolean; editedValue?: AnswerValue }) => Promise<{ version: number | undefined }>;
  onDecideMany?: (input: { expectedVersion: number }) => Promise<AiBatchResult>;
  showWhenAnswered?: boolean;
  readCurrent?: () => Promise<{ answers: Record<string, AnswerValue | undefined>; version: number } | undefined>;
}

function setup(o: Setup) {
  const sub = fake.addDraft(o.answers ?? {}, 'd1');
  const focusQuestion = vi.fn();
  const hook = renderHook(
    () => {
      const auto = useAutosave({
        submissionId: sub.id,
        viewId: 'round1',
        definition: INNOVATION_DEFINITION,
        initialAnswers: o.answers ?? {},
        initialVersion: sub.version,
        debounceMs: 5,
        retryDelaysMs: [5, 5],
        ...(o.readCurrent ? { readCurrent: o.readCurrent } : {}),
      });
      const decisions = useSuggestionDecisions({
        auto,
        definition: INNOVATION_DEFINITION,
        suggestions: o.suggestions,
        provenance: {},
        onDecide: o.onDecide as never,
        onDecideMany: o.onDecideMany as never,
        focusQuestion,
        showWhenAnswered: o.showWhenAnswered ?? false,
      });
      return { auto, decisions };
    },
    { wrapper },
  );
  return { ...hook, focusQuestion, sub };
}

describe('W3: Edit on an answered question asks before it replaces what was typed', () => {
  it('keeps the typed answer and asks "Replace your answer?" first; agreeing puts the suggestion in the box', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    const onDecide = vi.fn(async () => ({ version: undefined }));
    const { result, focusQuestion } = setup({ answers: { 'basics.title': 'My own title' }, suggestions: [s], onDecide, showWhenAnswered: true });
    await act(async () => result.current.decisions.decide(s, 'edit'));
    expect(result.current.auto.answers['basics.title']).toBe('My own title');
    expect(result.current.decisions.overwrite).toBe(s);
    expect(focusQuestion).not.toHaveBeenCalled();
    await act(async () => result.current.decisions.confirmOverwrite());
    expect(result.current.auto.answers['basics.title']).toBe('Suggested title');
    expect(result.current.decisions.overwrite).toBeNull();
    expect(focusQuestion).toHaveBeenCalledWith('basics.title');
  });

  it('"Keep my answer" leaves the typed answer and the suggestion open', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    const { result } = setup({ answers: { 'basics.title': 'My own title' }, suggestions: [s], onDecide: async () => ({ version: undefined }), showWhenAnswered: true });
    await act(async () => result.current.decisions.decide(s, 'edit'));
    act(() => result.current.decisions.dismissOverwrite());
    expect(result.current.auto.answers['basics.title']).toBe('My own title');
    expect(result.current.decisions.open.get('basics.title')).toBe(s);
  });

  it('Edit on an empty question needs no question asked', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    const { result } = setup({ suggestions: [s], onDecide: async () => ({ version: undefined }) });
    await act(async () => result.current.decisions.decide(s, 'edit'));
    expect(result.current.decisions.overwrite).toBeNull();
    expect(result.current.auto.answers['basics.title']).toBe('Suggested title');
  });
});

describe('W8: what is typed while Use or Accept all is in flight is kept', () => {
  it('Use: the typed words stay and are saved, the suggestion does not replace them', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    let finish: (v: { version: number | undefined }) => void = () => undefined;
    const onDecide = vi.fn(
      () =>
        new Promise<{ version: number | undefined }>((resolve) => {
          finish = resolve;
        }),
    );
    const { result } = setup({ suggestions: [s], onDecide });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.decisions.decide(s, 'accept');
    });
    await waitFor(() => expect(onDecide).toHaveBeenCalled());
    // The server writes the suggestion (version 2) while the person types their own words.
    fake.externalEdit('d1', { 'basics.title': 'Suggested title' });
    act(() => result.current.auto.change('basics.title', 'Typed meanwhile'));
    await act(async () => {
      finish({ version: 2 });
      await done;
    });
    expect(result.current.auto.answers['basics.title']).toBe('Typed meanwhile');
    await waitFor(() => expect(result.current.auto.status.kind).toBe('saved'));
    expect(result.current.auto.conflicts).toEqual({});
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Typed meanwhile');
  });

  it('Accept all: a question typed in meanwhile keeps its text, the others take the suggestion', async () => {
    const a = suggestion('s1', 'basics.title', 'Suggested title');
    const b = suggestion('s2', 'strat.problem', 'Suggested problem');
    let finish: (v: AiBatchResult) => void = () => undefined;
    const onDecideMany = vi.fn(
      () =>
        new Promise<AiBatchResult>((resolve) => {
          finish = resolve;
        }),
    );
    const { result } = setup({ suggestions: [a, b], onDecideMany });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.decisions.acceptAll();
    });
    await waitFor(() => expect(onDecideMany).toHaveBeenCalled());
    fake.externalEdit('d1', { 'basics.title': 'Suggested title', 'strat.problem': 'Suggested problem' });
    act(() => result.current.auto.change('basics.title', 'Typed meanwhile'));
    const applied = [a, b].map((x) => ({ id: x.id, questionId: x.questionId, proposedValue: x.value, status: 'accepted' }));
    await act(async () => {
      finish({ version: 2, applied, skipped: [] } as unknown as AiBatchResult);
      await done;
    });
    expect(result.current.auto.answers['basics.title']).toBe('Typed meanwhile');
    expect(result.current.auto.answers['strat.problem']).toBe('Suggested problem');
    await waitFor(() => expect(result.current.auto.status.kind).toBe('saved'));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Typed meanwhile');
  });
});

describe('M2: focus follows Use', () => {
  it('moves the cursor to the question after Use, so it is not lost when the card goes', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    const { result, focusQuestion } = setup({
      suggestions: [s],
      onDecide: async () => {
        fake.externalEdit('d1', { 'basics.title': 'Suggested title' });
        return { version: 2 };
      },
    });
    await act(async () => result.current.decisions.decide(s, 'accept'));
    expect(result.current.auto.answers['basics.title']).toBe('Suggested title');
    expect(focusQuestion).toHaveBeenCalledWith('basics.title');
  });
});

const conflict = (currentVersion: number): AxiosError =>
  new AxiosError('conflict', '409', undefined, {}, { data: { error: { code: 'CONFLICT', message: 'Someone else changed this request.', currentVersion } }, status: 409, statusText: '', headers: {}, config: {} as never });

describe('a refused version is never adopted blind', () => {
  const readCurrent = async () => {
    const s = fake.submissions.get('d1')!;
    return { answers: { ...s.answers }, version: s.version };
  };

  it('Use: after a conflict the page learns what changed (another tab) before it tries again', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    let calls = 0;
    const onDecide = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        fake.externalEdit('d1', { 'basics.description': 'Written in another tab' });
        throw conflict(2);
      }
      fake.externalEdit('d1', { 'basics.title': 'Suggested title' });
      return { version: 3 };
    });
    const { result } = setup({ suggestions: [s], onDecide, readCurrent });
    await act(async () => result.current.decisions.decide(s, 'accept'));
    expect(onDecide).toHaveBeenCalledTimes(2);
    expect(result.current.auto.answers['basics.description']).toBe('Written in another tab');
    expect(result.current.auto.answers['basics.title']).toBe('Suggested title');
  });

  it('Accept all: the same', async () => {
    const a = suggestion('s1', 'basics.title', 'Suggested title');
    let calls = 0;
    const onDecideMany = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        fake.externalEdit('d1', { 'basics.description': 'Written in another tab' });
        throw conflict(2);
      }
      fake.externalEdit('d1', { 'basics.title': 'Suggested title' });
      return { version: 3, applied: [{ id: 's1', questionId: 'basics.title', proposedValue: 'Suggested title', status: 'accepted' }], skipped: [] } as unknown as AiBatchResult;
    });
    const { result } = setup({ suggestions: [a], onDecideMany, readCurrent });
    await act(async () => result.current.decisions.acceptAll());
    expect(onDecideMany).toHaveBeenCalledTimes(2);
    expect(result.current.auto.answers['basics.description']).toBe('Written in another tab');
  });
});

describe('F4: saving stays on hold until the re-read after a refused version is applied', () => {
  it('Use: words typed while the page re-reads are not sent at a version it has not read', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    let calls = 0;
    const onDecide = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        fake.externalEdit('d1', { 'basics.description': 'Written in another tab' });
        throw conflict(2);
      }
      fake.externalEdit('d1', { 'basics.title': 'Suggested title' });
      return { version: 3 };
    });
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let reading = false;
    const readCurrent = async () => {
      reading = true;
      await gate;
      const cur = fake.submissions.get('d1')!;
      return { answers: { ...cur.answers }, version: cur.version };
    };
    const { result } = setup({ suggestions: [s], onDecide, readCurrent });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.decisions.decide(s, 'accept');
    });
    await waitFor(() => expect(reading).toBe(true));
    act(() => result.current.auto.change('strat.problem', 'Typed during the re-read'));
    await new Promise((r) => setTimeout(r, 80));
    expect(fake.patches()).toHaveLength(0);
    await act(async () => {
      open();
      await done;
    });
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe('Typed during the re-read'));
    expect(result.current.auto.answers['basics.description']).toBe('Written in another tab');
  });

  it('Use: when the re-read fails, the decision is not sent again at a version nobody read', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    const onDecide = vi.fn(async () => {
      throw conflict(2);
    });
    const { result } = setup({
      suggestions: [s],
      onDecide,
      readCurrent: async () => {
        throw new Error('offline');
      },
    });
    await act(async () => result.current.decisions.decide(s, 'accept'));
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect(result.current.decisions.problem).toMatch(/could not check/i);
  });
});

describe('F10: the cursor moves after Use only if the person has not moved on', () => {
  const pending = () => {
    let finish: (v: { version: number | undefined }) => void = () => undefined;
    const onDecide = vi.fn(
      () =>
        new Promise<{ version: number | undefined }>((resolve) => {
          finish = resolve;
        }),
    );
    return { onDecide, finish: (v: { version: number | undefined }) => finish(v) };
  };

  it('typing in another question since pressing Use keeps the cursor where it is', async () => {
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    const p = pending();
    const { result, focusQuestion } = setup({ suggestions: [s], onDecide: p.onDecide });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.decisions.decide(s, 'accept');
    });
    await waitFor(() => expect(p.onDecide).toHaveBeenCalled());
    act(() => result.current.auto.change('basics.description', 'Typing elsewhere'));
    await act(async () => {
      fake.externalEdit('d1', { 'basics.title': 'Suggested title' });
      p.finish({ version: 2 });
      await done;
    });
    expect(focusQuestion).not.toHaveBeenCalled();
  });

  it('moving the cursor to another box since pressing Use keeps it there', async () => {
    const button = document.body.appendChild(document.createElement('button'));
    const other = document.body.appendChild(document.createElement('input'));
    button.focus();
    const s = suggestion('s1', 'basics.title', 'Suggested title');
    const p = pending();
    const { result, focusQuestion } = setup({ suggestions: [s], onDecide: p.onDecide });
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.decisions.decide(s, 'accept');
    });
    await waitFor(() => expect(p.onDecide).toHaveBeenCalled());
    other.focus();
    await act(async () => {
      fake.externalEdit('d1', { 'basics.title': 'Suggested title' });
      p.finish({ version: 2 });
      await done;
    });
    expect(focusQuestion).not.toHaveBeenCalled();
    button.remove();
    other.remove();
  });
});

describe('F13: Use never replaces typed words the server never saw without asking', () => {
  const person = { sponsorId: 'sp-1', displayName: 'Maria Gomez', mail: 'm.gomez@example.org', title: 'Director', department: 'Nursing' };

  it('asks "Replace your answer?" first; agreeing uses the suggestion', async () => {
    const s = suggestion('s1', 'strat.sponsor', person);
    const onDecide = vi.fn(async () => {
      fake.externalEdit('d1', { 'strat.sponsor': person });
      return { version: 2 };
    });
    const { result } = setup({ suggestions: [s], onDecide, showWhenAnswered: true });
    // Not a person yet: the form keeps it in the box and does not send it.
    act(() => result.current.auto.change('strat.sponsor', 'half a name'));
    await act(async () => result.current.decisions.decide(s, 'accept'));
    expect(onDecide).not.toHaveBeenCalled();
    expect(result.current.decisions.overwrite).toBe(s);
    expect(result.current.auto.answers['strat.sponsor']).toBe('half a name');
    await act(async () => result.current.decisions.confirmOverwrite());
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect(result.current.auto.answers['strat.sponsor']).toEqual(person);
  });

  it('Accept all leaves that question for the person and says so', async () => {
    const a = suggestion('s1', 'basics.title', 'Suggested title');
    const b = suggestion('s2', 'strat.sponsor', person);
    const onDecideMany = vi.fn(async () => {
      fake.externalEdit('d1', { 'basics.title': 'Suggested title' });
      return { version: 2, applied: [{ id: 's1', questionId: 'basics.title', proposedValue: 'Suggested title', status: 'accepted' }], skipped: [] } as unknown as AiBatchResult;
    });
    const { result } = setup({ suggestions: [a, b], onDecideMany, showWhenAnswered: true });
    act(() => result.current.auto.change('strat.sponsor', 'half a name'));
    await act(async () => result.current.decisions.acceptAll());
    const sent = (onDecideMany.mock.calls as unknown as [{ decisions: { suggestionId: string }[] }][])[0]?.[0].decisions.map((d) => d.suggestionId);
    expect(sent).toEqual(['s1']);
    expect(result.current.auto.answers['strat.sponsor']).toBe('half a name');
    expect(result.current.decisions.acceptAllResult).toMatch(/not saved yet/i);
  });
});
