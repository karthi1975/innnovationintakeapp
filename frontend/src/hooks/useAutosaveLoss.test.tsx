/**
 * Autosave: the ways typed work used to be lost or overwritten (QA-full-review W2, W8, W10, W11, W16).
 * Each test failed before its fix.
 */
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeSubmissionApi } from '../test/fakeSubmissionApi.ts';
import { useAutosave, type AutosaveOptions } from './useAutosave.ts';
import { announceSignedBackIn } from './useAutosaveSession.ts';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  fake.uninstall();
  onlineManager.setOnline(true);
});

function setup(extra: Partial<AutosaveOptions> = {}) {
  const sub = fake.addDraft({}, 'd1');
  return renderHook(
    () =>
      useAutosave({
        submissionId: sub.id,
        viewId: 'round1',
        definition: INNOVATION_DEFINITION,
        initialAnswers: {},
        initialVersion: sub.version,
        debounceMs: 5,
        retryDelaysMs: [5, 5, 5],
        ...extra,
      }),
    { wrapper },
  );
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('W2: non-stop typing is still saved (maximum wait)', () => {
  it('saves while the person keeps typing, not only after they stop', async () => {
    const { result } = setup({ debounceMs: 80, maxWaitMs: 150 });
    for (let i = 1; i <= 12; i += 1) {
      act(() => result.current.change('basics.title', 'x'.repeat(i)));
      await sleep(30);
    }
    // 360 ms of typing with a pause that never reaches 80 ms: something must have been saved already.
    expect(fake.patches().length).toBeGreaterThanOrEqual(1);
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('xxxxxxxxxxxx'));
  });
});

describe('W2: the session ended while saving', () => {
  it('keeps the answer, says why it is not saved, and saves it when the person signs in again', async () => {
    fake.failSaves = Infinity;
    fake.failSavesWith = 'unauthorized';
    const { result } = setup();
    act(() => result.current.change('basics.title', 'Typed while signed out'));
    await waitFor(() => expect(result.current.status.kind).toBe('failed'));
    expect(result.current.problem).toMatch(/signed out/i);
    expect(result.current.answers['basics.title']).toBe('Typed while signed out');
    fake.failSaves = 0;
    act(() => announceSignedBackIn());
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Typed while signed out');
  });

  it('treats a 401 as worth retrying, so the status says "Trying again" and not a dead end', async () => {
    fake.failSaves = 1;
    fake.failSavesWith = 'unauthorized';
    const { result } = setup();
    const seen: string[] = [];
    act(() => result.current.change('basics.title', 'A'));
    await waitFor(() => {
      seen.push(result.current.status.kind);
      expect(result.current.status.kind).toBe('saved');
    });
    expect(fake.patches().length).toBeGreaterThanOrEqual(2);
  });
});

describe('W10: offline saves fail fast', () => {
  it('shows "Not saved. Trying again" instead of "Saving..." for ever', async () => {
    onlineManager.setOnline(false);
    fake.failSaves = 1;
    const { result } = setup({ retryDelaysMs: [400, 400, 400] });
    act(() => result.current.change('basics.title', 'Offline'));
    await waitFor(() => expect(result.current.status.kind).toBe('retrying'));
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Offline');
  });
});

describe('W11: after a version conflict is adopted, the page learns the answers it did not send', () => {
  it('shows a colleague\'s change to another question, and leaves unsaved typing alone', async () => {
    const readCurrent = async () => {
      const s = fake.submissions.get('d1')!;
      return { answers: { ...s.answers }, version: s.version };
    };
    const { result } = setup({ readCurrent });
    // A question held back (the form rejects it), so it stays typed and unsent.
    act(() => result.current.change('strat.sponsor', 'not a person yet'));
    fake.externalEdit('d1', { 'basics.description': 'Colleague text', 'strat.sponsor': { sponsorId: 'sp-1', displayName: 'Maria Gomez', mail: 'm.gomez@example.org', title: 'Director', department: 'Nursing' } });
    act(() => result.current.change('basics.title', 'Mine'));
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    await waitFor(() => expect(result.current.answers['basics.description']).toBe('Colleague text'));
    expect(result.current.answers['strat.sponsor']).toBe('not a person yet');
    expect(result.current.valueOf('basics.description')).toBe('Colleague text');
    expect(result.current.answers['basics.title']).toBe('Mine');
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Mine');
  });
});

describe('W11 race: the re-read must not take a version it has not seen the answers of', () => {
  const person = (id: string) => ({ sponsorId: id, displayName: `Person ${id}`, mail: `${id}@example.org`, title: 'Director', department: 'Nursing' });
  it('keeps the older version when a colleague changed a question the person has typed in, so the next save meets a conflict', async () => {
    let raced = false;
    const readCurrent = async () => {
      if (!raced) {
        raced = true;
        // Between the 409 and this re-read, a colleague answers the sponsor question.
        fake.externalEdit('d1', { 'strat.sponsor': person('sp-9') });
      }
      const s = fake.submissions.get('d1')!;
      return { answers: { ...s.answers }, version: s.version };
    };
    const { result } = setup({ readCurrent });
    act(() => result.current.change('strat.sponsor', 'typing a name'));
    fake.externalEdit('d1', { 'basics.description': 'Colleague text' });
    act(() => result.current.change('basics.title', 'Mine'));
    await waitFor(() => expect(result.current.answers['basics.description']).toBe('Colleague text'));
    // The person now picks their own sponsor: it must not silently replace the colleague's.
    act(() => result.current.change('strat.sponsor', person('sp-1')));
    await waitFor(() => expect(result.current.conflicts['strat.sponsor']).toBeDefined());
    expect(fake.submissions.get('d1')?.answers['strat.sponsor']).toEqual(person('sp-9'));
  });
});

describe('W16: a lost reply is not someone else\'s change', () => {
  it('does not say "Someone else changed" about the person\'s own earlier answer', async () => {
    fake.loseReplies = 1;
    const { result } = setup({ retryDelaysMs: [1000, 1000, 1000] });
    act(() => result.current.change('basics.title', 'A'));
    await waitFor(() => expect(result.current.status.kind).toBe('retrying'));
    act(() => result.current.change('basics.title', 'AB'));
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(result.current.conflicts).toEqual({});
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('AB');
    expect(result.current.answers['basics.title']).toBe('AB');
  });
});

describe('W8: text typed while a suggestion decision is in flight', () => {
  it('adopt keeps what the person typed since, and saves it after the decision', async () => {
    const { result } = setup();
    const since = result.current.editCount('basics.title');
    // The decision answers (version 2 on the server holds the suggestion), but the person typed meanwhile.
    fake.externalEdit('d1', { 'basics.title': 'Suggested' });
    const release = result.current.hold();
    act(() => result.current.change('basics.title', 'My own words'));
    act(() => result.current.adopt('basics.title', 'Suggested', 2, since));
    act(() => release());
    expect(result.current.answers['basics.title']).toBe('My own words');
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(result.current.conflicts).toEqual({});
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('My own words');
  });

  it('adopt without a typed change still shows the suggestion', async () => {
    const { result } = setup();
    const since = result.current.editCount('basics.title');
    act(() => result.current.adopt('basics.title', 'Suggested', 2, since));
    expect(result.current.answers['basics.title']).toBe('Suggested');
  });
});

describe('hold(): nothing is sent while a suggestion decision is on its way', () => {
  it('keeps typed words unsent until the hold is released, then sends them', async () => {
    const { result } = setup();
    const release = result.current.hold();
    act(() => result.current.change('basics.title', 'Typed during the hold'));
    await sleep(80);
    expect(fake.patches()).toHaveLength(0);
    act(() => release());
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Typed during the hold'));
  });
});

describe('F2: a question whose current value cannot be read is never saved over', () => {
  const person = { sponsorId: 'sp-1', displayName: 'Maria Gomez', mail: 'm.gomez@example.org', title: 'Director', department: 'Nursing' };
  it('without a way to read: after a refused version, a later edit of a question a colleague changed stays unsaved', async () => {
    const { result } = setup();
    // A colleague changes the description; this person's title save is refused and retried at the new version.
    fake.externalEdit('d1', { 'basics.description': 'Colleague text' });
    act(() => result.current.change('basics.title', 'Mine'));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Mine'));
    // The page never learned the description; editing it now must not replace the colleague's text silently.
    act(() => result.current.change('basics.description', 'My text, written over theirs without knowing'));
    await waitFor(() => expect(result.current.status.kind).toBe('failed'));
    expect(fake.submissions.get('d1')?.answers['basics.description']).toBe('Colleague text');
    expect(result.current.hasUnsaved()).toBe(true);
    expect(result.current.problem).toMatch(/could not check/i);
  });

  it('when the read works again the edit meets the colleague\'s text as a conflict, not an overwrite', async () => {
    let works = false;
    const readCurrent = async () => {
      if (!works) throw new Error('offline');
      const s = fake.submissions.get('d1')!;
      return { answers: { ...s.answers }, version: s.version };
    };
    const { result } = setup({ readCurrent });
    fake.externalEdit('d1', { 'strat.sponsor': person });
    act(() => result.current.change('basics.title', 'Mine'));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Mine'));
    act(() => result.current.change('strat.sponsor', { ...person, sponsorId: 'sp-2', displayName: 'Other Person' }));
    await waitFor(() => expect(result.current.status.kind).toBe('failed'));
    expect((fake.submissions.get('d1')?.answers['strat.sponsor'] as { sponsorId: string }).sponsorId).toBe('sp-1');
    works = true;
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.conflicts['strat.sponsor']).toBeDefined());
    expect((fake.submissions.get('d1')?.answers['strat.sponsor'] as { sponsorId: string }).sponsorId).toBe('sp-1');
  });
});

describe('F14, F15: saving starts again at once, not after the next wait', () => {
  it('when the connection returns', async () => {
    fake.failSaves = 1;
    const { result } = setup({ retryDelaysMs: [60_000, 60_000] });
    act(() => result.current.change('basics.title', 'Waiting for the network'));
    await waitFor(() => expect(result.current.status.kind).toBe('retrying'));
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Waiting for the network');
  });

  it('when the person signs in again, even in the middle of a long wait', async () => {
    fake.failSaves = 1;
    fake.failSavesWith = 'unauthorized';
    const { result } = setup({ retryDelaysMs: [60_000, 60_000] });
    act(() => result.current.change('basics.title', 'Waiting for sign-in'));
    await waitFor(() => expect(result.current.status.kind).toBe('retrying'));
    act(() => announceSignedBackIn());
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Waiting for sign-in');
  });
});

describe('R2, R4, R5: after the form goes, nothing new is sent', () => {
  it('words typed and not yet sent are not sent by leaving (that is the leave dialog\'s decision)', async () => {
    const { result, unmount } = setup({ debounceMs: 5000, maxWaitMs: 10000 });
    act(() => result.current.change('basics.title', 'Typed just before leaving'));
    unmount();
    await sleep(150);
    expect(fake.patches()).toHaveLength(0);
  });

  it('a retry that was waiting does not start', async () => {
    fake.failSaves = 1;
    // Long enough that the page is gone before the retry is due, also on a slow computer; the sleep below outlasts it.
    const { result, unmount } = setup({ retryDelaysMs: [1000, 1000] });
    act(() => result.current.change('basics.title', 'Waiting to retry'));
    await waitFor(() => expect(result.current.status.kind).toBe('retrying'));
    const before = fake.patches().length;
    unmount();
    await sleep(1300);
    expect(fake.patches()).toHaveLength(before);
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBeUndefined();
  });

  it('a batch held back by hold() is not sent when the hold is released after the form went', async () => {
    const { result, unmount } = setup();
    const release = result.current.hold();
    act(() => result.current.change('basics.title', 'Held back'));
    unmount();
    release();
    await sleep(150);
    expect(fake.patches()).toHaveLength(0);
  });

  it('signing in again, the connection returning, retry and flush start nothing once the form is gone', async () => {
    fake.failSaves = Infinity;
    fake.failSavesWith = 'unauthorized';
    const { result, unmount } = setup({ retryDelaysMs: [5] });
    act(() => result.current.change('basics.title', 'Signed out'));
    await waitFor(() => expect(result.current.status.kind).toBe('failed'));
    const before = fake.patches().length;
    fake.failSaves = 0;
    const { retry, flush } = result.current;
    unmount();
    act(() => {
      announceSignedBackIn();
      window.dispatchEvent(new Event('online'));
      retry();
    });
    await flush();
    await sleep(100);
    expect(fake.patches()).toHaveLength(before);
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBeUndefined();
  });

  it('a save already on its way may finish, but nothing follows it', async () => {
    const { result, unmount } = setup({ debounceMs: 0 });
    act(() => result.current.change('basics.title', 'First'));
    await waitFor(() => expect(fake.patches().length).toBeGreaterThanOrEqual(1));
    act(() => result.current.change('basics.title', 'Second'));
    unmount();
    await sleep(150);
    expect(fake.submissions.get('d1')?.answers['basics.title']).not.toBe('Second');
  });
});

describe('the maximum wait counts from the first unsaved change of each burst', () => {
  it('a new burst after a save waits the pause again instead of sending at every keystroke', async () => {
    const { result } = setup({ debounceMs: 800, maxWaitMs: 2000 });
    act(() => result.current.change('basics.title', 'A'));
    await waitFor(() => expect(fake.patches()).toHaveLength(1));
    await sleep(600);
    for (const text of ['AB', 'ABC', 'ABCD']) {
      act(() => result.current.change('basics.title', text));
      await sleep(250);
    }
    // More than the maximum wait since the first burst began, but only 250 ms since the last key (the pause is 800 ms): nothing more is
    // sent yet. The times are long so that a slow computer does not end the pause by itself.
    expect(fake.patches()).toHaveLength(1);
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('ABCD'));
  });
});

describe('Send is not held back by an offline flag', () => {
  it('the transition request is made even when the browser says it is offline', async () => {
    const { useTransition } = await import('./queries/useSubmissions.ts');
    fake.addDraft({}, 'd2');
    const { result } = renderHook(() => useTransition('d2'), { wrapper });
    onlineManager.setOnline(false);
    let outcome = 'pending';
    act(() => {
      void result.current
        .mutateAsync({ transitionId: 'submit', expectedVersion: 1 } as never)
        .then(
          () => (outcome = 'done'),
          () => (outcome = 'failed'),
        );
    });
    await waitFor(() => expect(outcome).not.toBe('pending'));
  });
});

describe('re-read after a refused version recognises what this page itself sent', () => {
  it('a lost reply followed by a colleague\'s change to another question is not a conflict on the person\'s own answer', async () => {
    fake.loseReplies = 1;
    const readCurrent = async () => {
      const s = fake.submissions.get('d1')!;
      return { answers: { ...s.answers }, version: s.version };
    };
    const { result } = setup({ readCurrent, retryDelaysMs: [1000, 1000, 1000] });
    act(() => result.current.change('basics.title', 'A'));
    await waitFor(() => expect(result.current.status.kind).toBe('retrying'));
    fake.externalEdit('d1', { 'basics.description': 'Colleague text' });
    await waitFor(() => expect(result.current.status.kind).toBe('saved'));
    act(() => result.current.change('basics.title', 'AB'));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('AB'));
    expect(result.current.conflicts).toEqual({});
    expect(result.current.answers['basics.description']).toBe('Colleague text');
  });
});

describe('a re-read after a refused decision recognises words this page sent whose reply was lost', () => {
  it('the person\'s own earlier text on the server is not "someone else\'s change" when they have typed more since', async () => {
    fake.loseReplies = 1;
    const readCurrent = async () => {
      const s = fake.submissions.get('d1')!;
      return { answers: { ...s.answers }, version: s.version };
    };
    const { result } = setup({ readCurrent, retryDelaysMs: [60_000, 60_000] });
    act(() => result.current.change('basics.title', 'A'));
    await waitFor(() => expect(result.current.status.kind).toBe('retrying'));
    act(() => result.current.change('basics.title', 'AB'));
    // A suggestion decision was refused for a stale version: the page reads the request again.
    await act(async () => {
      await result.current.catchUp(fake.submissions.get('d1')!.version);
    });
    act(() => announceSignedBackIn());
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('AB'));
    expect(result.current.conflicts).toEqual({});
  });
});
