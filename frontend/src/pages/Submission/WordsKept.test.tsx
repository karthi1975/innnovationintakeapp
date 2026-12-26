/**
 * Words typed and not saved are never dropped when the request moves on by itself (a question withdrawn, sent from another tab), a Send whose first save
 * fails ends there and is never sent later, and the next person on the same page sees nothing of it.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App.tsx';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

const NOT_SAVED = 'These words were not saved. Copy them if you still need them.';
const NOT_SENT = 'These words were not sent. Copy them if you still need them.';
const infoRequest = { message: 'Which units?', askedQuestionIds: ['basics.beneficiaries'], askedBy: 'Ana Shah', at: '2026-12-01T09:00:00.000Z' };
const request = () => fake.submissions.get('m1')!;
const sends = () => fake.calls.filter((c) => c.path.endsWith('/transitions')).length;
const addAsked = () => fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest });
const readAgain = (client: ReturnType<typeof renderApp>['client']) => act(() => client.refetchQueries({ queryKey: ['submissions', 'detail', 'm1'] }));
const TITLE = COMPLETE_ROUND1['basics.title'] as string;

/** The two pages: what is typed, where, and the button that sends. */
const PAGES = [
  {
    page: 'the reply',
    path: '/submissions/m1/respond',
    start: () => void addAsked(),
    box: /Your response to the analyst/,
    was: '',
    send: 'Send my answers to Ana Shah',
    gone: 'Nothing is waiting for you on this request.',
  },
  {
    page: 'the form',
    path: '/submissions/m1/edit?step=1',
    start: () => void fake.addDraft(COMPLETE_ROUND1, 'm1'),
    box: /title/i,
    was: TITLE,
    send: 'Send to the intake team',
    gone: 'This request can no longer be edited here.',
  },
  {
    page: 'the form while a question is open',
    path: '/submissions/m1/edit?step=1',
    start: () => void addAsked(),
    box: /title/i,
    was: TITLE,
    send: '',
    gone: 'This request can no longer be edited here.',
  },
  {
    page: 'the page that describes the idea',
    path: '/submissions/m1/describe',
    start: () => void fake.addDraft(COMPLETE_ROUND1, 'm1'),
    box: /describe your idea|your idea|own words/i,
    was: '',
    send: '',
    gone: 'This request can no longer be edited here.',
  },
];

describe.each(PAGES)('$page leaves the page by itself', ({ path, start, box, was, gone }) => {
  const open = async () => {
    start();
    const app = renderApp(path);
    return { ...app, user: userEvent.setup(), input: await screen.findByRole('textbox', { name: box }) };
  };

  it('the words that were not saved are shown there to copy, until Done', async () => {
    const { client, user, input } = await open();
    fake.failSaves = Infinity;
    await user.type(input, ' Late words.');
    Object.assign(request(), { stage: 'triage' });
    await readAgain(client);
    expect(await screen.findByText(gone)).toBeInTheDocument();
    expect(screen.getByText(NOT_SAVED)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: box })).toHaveValue(was === '' ? 'Late words.' : `${was} Late words.`);
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });

  it('with everything saved nothing more is said', async () => {
    const { client, user, input } = await open();
    await user.type(input, 'x');
    await waitFor(() => expect(Object.values(request().answers)).toContain(`${was}x`));
    Object.assign(request(), { stage: 'triage' });
    await readAgain(client);
    expect(await screen.findByText(gone)).toBeInTheDocument();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });

  it('leaving by the person’s own choice keeps nothing', async () => {
    const { user, input, router } = await open();
    fake.failSaves = Infinity;
    await user.type(input, ' Late words.');
    act(() => void router.navigate('/home'));
    await user.click(await screen.findByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/home'));
    fake.failSaves = 0;
    Object.assign(request(), { stage: 'triage' });
    await act(() => router.navigate(path));
    expect(await screen.findByText(gone)).toBeInTheDocument();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });
});

describe('Send while the answers cannot be saved', () => {
  it('the first save that fails ends the press: it says so, the boxes open, the retries go on, and it is never sent by itself', async () => {
    addAsked();
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond', { retryDelaysMs: [1500, 1500, 1500] });
    const input = await screen.findByRole('textbox', { name: /Your response to the analyst/ });
    fake.failSaves = Infinity;
    await user.type(input, 'Four West.');
    const at = Date.now();
    await user.click(screen.getByRole('button', { name: 'Send my answers to Ana Shah' }));
    expect(await screen.findByText(/Your answers are not all saved yet, so nothing was sent/)).toBeInTheDocument();
    expect(Date.now() - at).toBeLessThan(1400);
    expect(input).not.toHaveAttribute('readonly');
    fake.failSaves = 0;
    await waitFor(() => expect(request().answers['info.response']).toBe('Four West.'));
    await act(() => new Promise((r) => setTimeout(r, 100)));
    expect(sends()).toBe(0);
    await user.click(screen.getByRole('button', { name: 'Send my answers to Ana Shah' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(sends()).toBe(1);
  });

  it('the form does the same', async () => {
    fake.addDraft(COMPLETE_ROUND1, 'm1');
    const user = userEvent.setup();
    const { router } = renderApp('/submissions/m1/edit?step=1', { retryDelaysMs: [1500, 1500, 1500] });
    const input = await screen.findByRole('textbox', { name: /title/i });
    fake.failSaves = Infinity;
    await user.type(input, '!');
    await act(() => router.navigate('/submissions/m1/edit?step=99'));
    await user.click(await screen.findByRole('button', { name: 'Send to the intake team' }));
    expect(await screen.findByText(/Your answers are not all saved yet, so nothing was sent/, {}, { timeout: 1300 })).toBeInTheDocument();
    fake.failSaves = 0;
    await waitFor(() => expect(request().answers['basics.title']).toBe(`${TITLE}!`));
    await act(() => new Promise((r) => setTimeout(r, 100)));
    expect(sends()).toBe(0);
  });

  it('a save that is only slow keeps the lock, and then it is sent', async () => {
    addAsked();
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    const input = await screen.findByRole('textbox', { name: /Your response to the analyst/ });
    let letGo: () => void = () => undefined;
    fake.hold = new Promise((r) => (letGo = r));
    await user.type(input, 'Four West.');
    await user.click(screen.getByRole('button', { name: 'Send my answers to Ana Shah' }));
    await act(() => new Promise((r) => setTimeout(r, 200)));
    expect(input).toHaveAttribute('readonly');
    expect(screen.queryByText(/not all saved yet/)).toBeNull();
    act(letGo);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
  });
});

it('another person on the same open page never sees the words', async () => {
  addAsked();
  usePersonaStore.setState({ personaId: 'sam-ortiz' });
  window.history.replaceState(null, '', '/submissions/m1/respond');
  const user = userEvent.setup();
  render(<App />);
  const input = await screen.findByRole('textbox', { name: /Your response to the analyst/ });
  fake.failSaves = Infinity;
  await user.type(input, 'Private words.');
  // Sent from another tab meanwhile: the receipt comes, with the words that did not go.
  Object.assign(request(), {
    stage: 'triage',
    history: [{ id: 'h5', at: '2026-12-01T10:00:00.000Z', actor: 'You', action: 'respondInfo', label: 'You answered', toStage: 'triage' }],
  });
  await user.click(screen.getByRole('button', { name: 'Send my answers to Ana Shah' }));
  expect(await screen.findByText(NOT_SENT)).toBeInTheDocument();
  act(() => usePersonaStore.setState({ personaId: 'ada-park' }));
  // The same person's page opened by the next one, on the same tab.
  act(() => {
    window.history.pushState(null, '', '/submissions/m1/sent');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
  expect(screen.queryByText(NOT_SENT)).toBeNull();
  expect(screen.queryByDisplayValue('Private words.')).toBeNull();
});
