/** The reply when the answer to Send is lost (S29, S43): the page says it cannot tell, sends nothing twice, and Reload settles it. */
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { api } from '../../services/api.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
let undo: () => void = () => undefined;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  fake.add({
    id: 'm1',
    stage: 'moreInfo',
    reference: 'INN-2026-0004',
    answers: COMPLETE_ROUND1,
    infoRequest: { message: 'Which units?', askedQuestionIds: ['basics.beneficiaries'], askedBy: 'Ana Shah', at: '2026-12-01T09:00:00.000Z' },
  });
});
afterEach(() => {
  undo();
  undo = () => undefined;
  onlineManager.setOnline(true);
  fake.uninstall();
});

const LOST = 'We could not tell whether it was sent.';
const sends = () => fake.calls.filter((c) => c.path.endsWith('/transitions')).length;
const typeReply = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(await screen.findByRole('textbox', { name: /Your response to the analyst/ }), 'Pilot on 4 West.');
  // Saved first: else the write that is lost next could be this save, and not the Send.
  await waitFor(() => expect(fake.submissions.get('m1')?.answers['info.response']).toBe('Pilot on 4 West.'));
  const send = screen.getByRole('button', { name: 'Send my answers to Ana Shah' });
  await waitFor(() => expect(send).not.toHaveAttribute('aria-disabled', 'true'));
  return send;
};

describe('the reply when the answer is lost', () => {
  it('taken: says it cannot tell, and Reload goes to the receipt, which still names who asked', async () => {
    const user = userEvent.setup();
    const { container } = renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    undo = loseNextWrite(true);
    await user.click(send);
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    // While it is not known, Send waits: it is unavailable, the reason leads to Reload, and Reload is the one red button.
    expect(screen.getByRole('button', { name: 'Send my answers to Ana Shah' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'First, press Reload.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Reload$/ })).toHaveAttribute('data-variant', 'primary');
    await user.click(await screen.findByRole('button', { name: /^Reload$/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(screen.getByText(/Ana Shah/)).toBeInTheDocument();
    expect(sends()).toBe(1);
  });

  it('not taken: Reload keeps the person here with the text, and Send works again', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    undo = loseNextWrite(false);
    await user.click(send);
    await user.click(await screen.findByRole('button', { name: /^Reload$/ }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(screen.getByRole('textbox', { name: /Your response to the analyst/ })).toHaveValue('Pilot on 4 West.');
    await user.click(screen.getByRole('button', { name: 'Send my answers to Ana Shah' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(fake.submissions.get('m1')?.stage).toBe('triage');
  });

  it('offline: nothing is sent and the page says so', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    onlineManager.setOnline(false);
    await user.click(send);
    expect(await screen.findByText('You are offline, so nothing was sent.')).toBeInTheDocument();
    expect(sends()).toBe(0);
    expect(screen.getByRole('textbox', { name: /Your response to the analyst/ })).toHaveValue('Pilot on 4 West.');
  });
});

/** The next Send waits on the server until it is let go: `taken` runs it, then its answer comes or is lost. */
function holdNextSend(taken: boolean, answered: boolean): () => void {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let letGo: () => void = () => undefined;
  const gate = new Promise<void>((r) => (letGo = r));
  let used = false;
  api.defaults.adapter = (async (c: { url?: string }) => {
    if (used || !(c.url ?? '').endsWith('/transitions')) return inner(c as never);
    used = true;
    const res = taken ? await inner(c as never) : undefined;
    await gate;
    if (answered) return res;
    throw new AxiosError('Network Error', 'ERR_NETWORK', c as never, {});
  }) as never;
  undo = () => (api.defaults.adapter = inner as never);
  return letGo;
}
const box = () => screen.getByRole('textbox', { name: /Your response to the analyst/ });
const asked = () => screen.getByRole('textbox', { name: /Who will use it|benefit/i });
const request = () => fake.submissions.get('m1')!;
/** The staff ask again: the server keeps the first reply in its history and empties the box. */
const askAgain = () => {
  const s = request();
  delete s.answers['info.response'];
  Object.assign(s, {
    stage: 'moreInfo',
    version: s.version + 1,
    infoRequest: { message: 'And at which hours?', askedQuestionIds: [], askedBy: 'Ben Cole', at: '2026-12-02T09:00:00.000Z' },
    history: [
      ...(s.history ?? []),
      { id: 'h9', at: '2026-12-02T09:00:00.000Z', actor: 'Ben Cole', action: 'requestInfo', label: 'More information was asked', fromStage: 'triage', toStage: 'moreInfo' },
    ],
  });
};

describe('from the press of Send until it is known what happened, nothing on the reply can be changed', () => {
  it('on its way, and while it is not known: the boxes are read-only, not disabled, with their words and the focus', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    const letGo = holdNextSend(true, false);
    await user.click(send);
    await waitFor(() => expect(box()).toHaveAttribute('readonly'));
    expect(asked()).toHaveAttribute('readonly');
    await user.type(box(), ' More words.');
    expect(box()).toHaveValue('Pilot on 4 West.');
    act(letGo);
    await screen.findByText(LOST);
    expect(box()).toHaveAttribute('readonly');
    expect(box()).toBeEnabled();
    await user.type(box(), ' More words.');
    expect(box()).toHaveFocus();
    expect(box()).toHaveValue('Pilot on 4 West.');
    await user.click(screen.getByRole('button', { name: /^Reload$/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(screen.queryByText(/was not sent|were not sent/)).toBeNull();
  });

  it('not taken: Reload opens every box again, with every word', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    undo = loseNextWrite(false);
    await user.click(send);
    await user.click(await screen.findByRole('button', { name: /^Reload$/ }));
    await waitFor(() => expect(box()).not.toHaveAttribute('readonly'));
    await user.type(box(), ' More.');
    expect(box()).toHaveValue('Pilot on 4 West. More.');
    await waitFor(() => expect(request().answers['info.response']).toBe('Pilot on 4 West. More.'));
  });

  it('refused with a reason: the boxes open again', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    fake.externalEdit('m1', { 'basics.title': 'Another title' });
    await user.click(send);
    expect(await screen.findByText('Your request was not sent.')).toBeInTheDocument();
    expect(box()).not.toHaveAttribute('readonly');
  });

  it('the request is read again by itself while it is not known, and it was sent: the receipt comes', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    undo = loseNextWrite(true);
    await user.click(send);
    await screen.findByText(LOST);
    await act(() => client.refetchQueries({ queryKey: ['submissions', 'detail', 'm1'] }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
  });

  it('the same, read before the answer to Send is lost: the receipt comes as well', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    const letGo = holdNextSend(true, false);
    await user.click(send);
    await waitFor(() => expect(request().stage).toBe('triage'));
    await act(() => client.refetchQueries({ queryKey: ['submissions', 'detail', 'm1'] }));
    act(letGo);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
  });

  it('a word that never reached the server is shown once, to copy, on the receipt', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    // Sent from another tab; then a word typed here cannot be saved any more.
    Object.assign(request(), {
      stage: 'triage',
      history: [{ id: 'h5', at: '2026-12-01T10:00:00.000Z', actor: 'You', action: 'respondInfo', label: 'You answered', fromStage: 'moreInfo', toStage: 'triage' }],
    });
    fake.failSaves = Infinity;
    await user.type(box(), ' And 5 East.');
    await user.click(send);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(screen.getByText(/These words were not sent/)).toBeInTheDocument();
    const kept = box();
    expect(kept).toHaveValue('Pilot on 4 West. And 5 East.');
    expect(kept).toHaveAttribute('readonly');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText(/These words were not sent/)).toBeNull();
  });
});

describe('what happened is read from the request’s own history', () => {
  it('taken, and a new question asked meanwhile: says the first answers were sent and who asks, with an empty reply', async () => {
    const user = userEvent.setup();
    const { container } = renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    undo = loseNextWrite(true);
    await user.click(send);
    await screen.findByText(LOST);
    askAgain();
    await user.click(screen.getByRole('button', { name: /^Reload$/ }));
    expect(await screen.findByText('Your answers were sent. Ben Cole has asked something new.')).toBeInTheDocument();
    expect(await screen.findByText('“And at which hours?”')).toBeInTheDocument();
    expect(box()).toHaveValue('');
    expect(box()).not.toHaveAttribute('readonly');
    expect(screen.queryByText('Your request was not sent.')).toBeNull();
    expect(screen.queryByText(/Someone else changed this request/)).toBeNull();
    expect(container).not.toHaveTextContent(/kept but will not be sent/);
    expect(document.body).not.toHaveFocus();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    // The second reply is sent as any other.
    await user.type(box(), 'Days only.');
    await user.click(screen.getByRole('button', { name: 'Send my answers to Ben Cole' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
  });

  it('not taken, and the question withdrawn by the staff: that is not "sent"', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    undo = loseNextWrite(false);
    await user.click(send);
    await screen.findByText(LOST);
    Object.assign(request(), {
      stage: 'triage',
      version: request().version + 1,
      infoRequest: undefined,
      history: [{ id: 'h8', at: '2026-12-02T09:00:00.000Z', actor: 'Ana Shah', action: 'undo', label: 'Undone', fromStage: 'moreInfo', toStage: 'triage' }],
    });
    await user.click(screen.getByRole('button', { name: /^Reload$/ }));
    expect(await screen.findByText('Nothing is waiting for you on this request.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions/m1/respond');
  });

  it('the question was withdrawn while typing: says so, and does not wait for "Saved"', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/m1/respond');
    const send = await typeReply(user);
    Object.assign(request(), {
      stage: 'triage',
      infoRequest: undefined,
      history: [{ id: 'h8', at: '2026-12-02T09:00:00.000Z', actor: 'Ana Shah', action: 'undo', label: 'Undone', toStage: 'triage' }],
    });
    fake.failSaves = Infinity;
    await user.type(box(), ' And 5 East.');
    await user.click(send);
    expect(await screen.findByText(/The question was taken back/)).toBeInTheDocument();
    expect(screen.queryByText(/when the page says Saved/)).toBeNull();
    expect(box()).toHaveValue('Pilot on 4 West. And 5 East.');
  });

  it('another question arrives while a word is not saved: the page starts fresh for it, and the word is shown to copy', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/m1/respond');
    await typeReply(user);
    await waitFor(() => expect(request().answers['info.response']).toBe('Pilot on 4 West.'));
    fake.failSaves = Infinity;
    await user.type(box(), ' And 5 East.');
    askAgain();
    fake.failSaves = Infinity;
    await act(() => client.refetchQueries({ queryKey: ['submissions', 'detail', 'm1'] }));
    expect(await screen.findByText('“And at which hours?”')).toBeInTheDocument();
    const [old, fresh] = screen.getAllByRole('textbox', { name: /Your response to the analyst/ });
    expect(old).toHaveValue('Pilot on 4 West. And 5 East.');
    expect(old).toHaveAttribute('readonly');
    expect(fresh).toHaveValue('');
    expect(fresh).not.toHaveAttribute('readonly');
    fake.failSaves = 0;
  });
});
