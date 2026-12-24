/**
 * The requester's pages must not lose or overwrite what the person typed (QA-full-review W1, W3, W9, M1, M2, M14).
 * Each test failed before its fix.
 */
import { FluentProvider } from '@fluentui/react-components';
import type { AiSuggestionResponse } from '@intake/shared/api/ai';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AiPollContext } from '../../hooks/queries/useAiPrefill.ts';
import { SUBMISSION_QUERY_KEY } from '../../hooks/queries/useSubmissions.ts';
import { AutosaveTimingContext } from '../../hooks/useAutosave.ts';
import { REVIEW_NARRATIVE_QUESTION_ID } from '../../components/routing/RoutingReviewContext.ts';
import { routes } from '../../router/routes.tsx';
import { KeepFocusToolsAlive } from '../../components/common/AppDialog.tsx';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  fake.uninstall();
  onlineManager.setOnline(true);
});

/** The real routes with a query client the test can reach. */
function renderWithClient(route: string, { debounceMs = 5, retryDelaysMs = [5, 5, 5] }: { debounceMs?: number; retryDelaysMs?: readonly number[] } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const result = render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        <KeepFocusToolsAlive />
        <AutosaveTimingContext.Provider value={{ debounceMs, retryDelaysMs }}>
          <AiPollContext.Provider value={10}>
            <RouterProvider router={router} />
          </AiPollContext.Provider>
        </AutosaveTimingContext.Provider>
      </FluentProvider>
    </QueryClientProvider>,
  );
  return { ...result, client, router };
}

const titleBox = () => screen.findByRole('textbox', { name: /short title for your idea/i });
const sg = (id: string, questionId: string, proposedValue: AiSuggestionResponse['proposedValue'], quote: string): AiSuggestionResponse => ({
  id, jobId: 'j1', task: 'prefill', questionId, proposedValue, quote, status: 'pending',
});

describe('W1: a failed re-read does not replace a form that holds typed answers', () => {
  it('the one-question form keeps its text when the request cannot be read again', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const { client } = renderWithClient('/submissions/d1/edit', { debounceMs: 60_000 });
    await user.type(await titleBox(), 'Typed and not saved');
    fake.failDetailReads = true;
    await act(async () => {
      await client.refetchQueries({ queryKey: SUBMISSION_QUERY_KEY('d1') });
      await new Promise((r) => setTimeout(r, 50));
    });
    
    expect(screen.queryByText(/could not load your request/i)).toBeNull();
    expect(screen.getByRole('textbox', { name: /short title for your idea/i })).toHaveValue('Typed and not saved');
  });

  it('coming back online does not re-read the request under the form', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderWithClient('/submissions/d1/edit', { debounceMs: 60_000 });
    await user.type(await titleBox(), 'Typed and not saved');
    const reads = () => fake.calls.filter((c) => c.method === 'GET' && c.path === '/submissions/d1').length;
    const before = reads();
    fake.failDetailReads = true;
    await act(async () => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(reads()).toBe(before);
    expect(screen.getByRole('textbox', { name: /short title for your idea/i })).toHaveValue('Typed and not saved');
  });

  it('the one-screen page keeps its text too', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const { client } = renderWithClient('/submissions/d1/describe', { debounceMs: 60_000 });
    await user.type(await screen.findByRole('textbox', { name: /in your own words/ }), 'My idea so far');
    fake.failDetailReads = true;
    await act(async () => {
      await client.refetchQueries({ queryKey: SUBMISSION_QUERY_KEY('d1') });
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.queryByText(/could not load your request/i)).toBeNull();
    expect(screen.getByRole('textbox', { name: /in your own words/ })).toHaveValue('My idea so far');
  });

  it('the reply page keeps its text too', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1,
      infoRequest: { message: 'Two more things, please.', askedQuestionIds: [], askedBy: 'Ana Shah', at: '2026-12-01T09:00:00.000Z' },
    });
    const { client } = renderWithClient('/submissions/m1/respond', { debounceMs: 60_000 });
    await user.type(await screen.findByRole('textbox', { name: /Your response to the analyst/ }), 'Half a reply');
    fake.failDetailReads = true;
    await act(async () => {
      await client.refetchQueries({ queryKey: SUBMISSION_QUERY_KEY('m1') });
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(screen.queryByText(/could not load your request/i)).toBeNull();
    expect(screen.getByRole('textbox', { name: /Your response to the analyst/ })).toHaveValue('Half a reply');
  });

  it('a request that never loaded still says so, with Try again', async () => {
    fake.addDraft({}, 'd1');
    fake.failDetailReads = true;
    renderWithClient('/submissions/d1/edit');
    expect(await screen.findByText('We could not load your request.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('W9: one request\'s answers are never shown or saved under another', () => {
  it('moving the address from one draft to another shows the other draft\'s own answers', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const d2 = fake.addDraft({ 'basics.title': 'Second draft title' }, 'd2');
    const { client, router } = renderWithClient('/submissions/d1/edit?step=1');
    await user.type(await titleBox(), 'First draft title');
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('First draft title'));
    await waitFor(() => expect(screen.getByText(/^Saved \d{1,2}:\d{2}/)).toBeInTheDocument());
    // The other draft is already known to the page (visited before), as when history jumps between two drafts.
    client.setQueryData(SUBMISSION_QUERY_KEY('d2'), fake.response(d2));
    await act(async () => {
      await router.navigate('/submissions/d2/edit?step=1');
    });
    await waitFor(() => expect(screen.getByRole('textbox', { name: /short title for your idea/i })).toHaveValue('Second draft title'));
    expect(fake.submissions.get('d2')?.answers['basics.title']).toBe('Second draft title');
  });
});

describe('W9 on the other pages: the one-screen page and the reply page', () => {
  it('the one-screen page shows the other draft\'s own words and saves nothing under it', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const d2 = fake.addDraft({ [REVIEW_NARRATIVE_QUESTION_ID]: 'Second draft narrative' }, 'd2');
    const { client, router } = renderWithClient('/submissions/d1/describe');
    await user.type(await screen.findByRole('textbox', { name: /in your own words/ }), 'First draft narrative');
    client.setQueryData(SUBMISSION_QUERY_KEY('d2'), fake.response(d2));
    await act(async () => {
      await router.navigate('/submissions/d2/describe');
    });
    await waitFor(() => expect(screen.getByRole('textbox', { name: /in your own words/ })).toHaveValue('Second draft narrative'));
    await new Promise((r) => setTimeout(r, 100));
    expect(fake.submissions.get('d2')?.answers[REVIEW_NARRATIVE_QUESTION_ID]).toBe('Second draft narrative');
  });

  it('the reply page shows the other request\'s own state and saves nothing under it', async () => {
    const user = userEvent.setup();
    const info = { message: 'Two more things, please.', askedQuestionIds: [], askedBy: 'Ana Shah', at: '2026-12-01T09:00:00.000Z' };
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: info });
    const m2 = fake.add({ id: 'm2', stage: 'moreInfo', reference: 'INN-2026-0005', answers: COMPLETE_ROUND1, infoRequest: info });
    const { client, router } = renderWithClient('/submissions/m1/respond');
    await user.type(await screen.findByRole('textbox', { name: /Your response to the analyst/ }), 'Reply for the first');
    client.setQueryData(SUBMISSION_QUERY_KEY('m2'), fake.response(m2));
    await act(async () => {
      await router.navigate('/submissions/m2/respond');
    });
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Your response to the analyst/ })).toHaveValue(''));
    await new Promise((r) => setTimeout(r, 150));
    expect(JSON.stringify(fake.submissions.get('m2')?.answers)).not.toContain('Reply for the first');
  });
});

describe('W3: Edit on an answered question asks first', () => {
  it('keeps the typed answer, asks "Replace your answer", and the answer is replaced only when they agree', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'My own title' }, 'd1');
    fake.ai.suggestions = [sg('t1', 'basics.title', 'AI title', 'from the idea')];
    renderWithClient('/submissions/d1/describe');
    const group = await screen.findByRole('group', { name: /AI suggestion for: What is a short title/ });
    await user.click(within(group).getByRole('button', { name: /^Edit suggestion/ }));
    expect(await screen.findByText('Replace your answer with the suggestion?')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue('My own title');
    // Nothing was written yet.
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('My own title');
    await user.click(screen.getByRole('button', { name: 'Replace my answer' }));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('AI title'));
    expect(screen.queryByText('Replace your answer with the suggestion?')).toBeNull();
    // The box is open (not folded to one line) with the suggestion in it, and the cursor is there.
    const box = await screen.findByRole('textbox', { name: /short title/i });
    expect(box).toHaveValue('AI title');
    await waitFor(() => expect(box).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Change Title' })).toBeNull();
  });

  it('"Keep my answer" leaves the answer as it was', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'My own title' }, 'd1');
    fake.ai.suggestions = [sg('t1', 'basics.title', 'AI title', 'from the idea')];
    renderWithClient('/submissions/d1/describe');
    const group = await screen.findByRole('group', { name: /AI suggestion for: What is a short title/ });
    await user.click(within(group).getByRole('button', { name: /^Edit suggestion/ }));
    await user.click(await screen.findByRole('button', { name: 'Keep my answer' }));
    expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue('My own title');
    expect(screen.queryByText('Replace your answer with the suggestion?')).toBeNull();
  });
});

describe('M1 and M2: after a draft, Use does not start "Working…", and the cursor goes to the answer', () => {
  it('Use on one suggestion never shows Working again, never folds the list, and focuses the answered question', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderWithClient('/submissions/d1/describe');
    await user.type(await screen.findByRole('textbox', { name: /in your own words/ }), 'A robot that hands out medicine');
    fake.ai.suggestions = [sg('t1', 'basics.title', 'Medication robot', 'A robot'), sg('t2', 'basics.description', 'A robot that hands out medicine.', 'hands out')];
    await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
    await screen.findByText(/^2 suggestions are ready to check\./);

    // The refresh after Use takes a while: with the draft's own "Working…" condition it would show for that whole time.
    fake.ai.suggestionsDelayMs = 300;
    const seenWorking: boolean[] = [];
    const watch = new MutationObserver(() => seenWorking.push(screen.queryByText(/^Working…/) !== null));
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    const group = await screen.findByRole('group', { name: /AI suggestion for: Describe your idea in a few sentences/ });
    await user.click(within(group).getByRole('button', { name: /^Use suggestion/ }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Describe your idea in a few sentences/ })).toHaveValue('A robot that hands out medicine.'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 450));
    });
    watch.disconnect();
    expect(seenWorking.some(Boolean)).toBe(false);
    // M1: nothing folded (the list is as it was)
    expect(screen.queryByRole('button', { name: /^Change / })).toBeNull();
    // M2: the cursor is in the box the suggestion went to, not lost with the card
    expect(screen.getByRole('textbox', { name: /Describe your idea in a few sentences/ })).toHaveFocus();
  });
});

describe('M14: stale warnings go away once the save works', () => {
  it('"Your answers are not saved yet" disappears after Try again succeeds', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderWithClient('/submissions/d1/describe', { retryDelaysMs: [] });
    const words = await screen.findByRole('textbox', { name: /in your own words/ });
    // Failures first, so no save can have gone through while typing.
    fake.failSaves = Infinity;
    await user.type(words, 'My idea');
    await user.click(screen.getByRole('button', { name: 'Answer one question at a time' }));
    expect(await screen.findByText('Your answers are not saved yet.')).toBeInTheDocument();
    fake.failSaves = 0;
    await user.click(await screen.findByRole('button', { name: /try again/i }));
    await waitFor(() => expect(screen.getByText(/^Saved \d{1,2}:\d{2}/)).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText('Your answers are not saved yet.')).toBeNull());
  });

  it('the leave dialog closes (and the person moves on) when the save goes through while it is open', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const { router } = renderWithClient('/submissions/d1/edit?step=1', { retryDelaysMs: [1000, 1000, 1000] });
    fake.failSaves = 1;
    await user.type(await titleBox(), 'Typed');
    await waitFor(() => expect(screen.getByText(/not saved yet/i)).toBeInTheDocument());
    await act(async () => {
      void router.navigate('/home');
    });
    // Blocked while unsaved; the retry succeeds, so there is nothing to lose any more.
    await waitFor(() => expect(router.state.location.pathname).toBe('/home'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Home says so when "Waiting for you" cannot be read, instead of showing nothing', async () => {
    fake.addDraft({ 'basics.title': 'A draft' }, 'd1');
    fake.failReads = 2;
    fake.failReadsWith = 'server';
    renderWithClient('/home');
    const title = await screen.findByText('We could not load what is waiting for you.');
    expect(within(title.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
