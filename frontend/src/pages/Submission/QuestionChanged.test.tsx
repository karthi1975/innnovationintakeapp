/**
 * The question is taken back or replaced while the reply to it is being written (Z1): the reply never goes to a question the person has not seen.
 * What was written is kept to copy, and the page is drawn for the new question with an empty reply. And leaving after Send is final.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { api } from '../../services/api.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';

const A = '2026-12-01T09:00:00.000Z';
const B = '2026-12-02T09:00:00.000Z';
let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  fake.add({
    id: 'm1',
    stage: 'moreInfo',
    reference: 'INN-2026-0004',
    answers: COMPLETE_ROUND1,
    infoRequest: { message: 'Look again.', askedQuestionIds: [], askedBy: 'Bea Lin', at: A },
  });
});
afterEach(() => fake.uninstall());

const request = () => fake.submissions.get('m1')!;
const event = (id: string, action: string, toStage: string) => ({ id, at: B, actor: 'x', action, label: action, toStage });
const move = (change: object, ...events: ReturnType<typeof event>[]) => {
  const s = request();
  Object.assign(s, change, { version: s.version + 1, history: [...(s.history ?? []), ...events] });
};
const takeBack = () => move({ stage: 'triage', infoRequest: undefined }, event('h8', 'undo', 'triage'));
const askB = () => {
  delete request().answers['info.response']; // as the server has it: the reply of the round before is not carried into this one
  move({ stage: 'moreInfo', infoRequest: { message: 'May we close this request?', askedQuestionIds: [], askedBy: 'Bea Lin', at: B } }, event('h9', 'requestInfo', 'moreInfo'));
};
const REPLY = /Your response to the analyst/;
const SEND = 'Send my answers to Bea Lin';
const CHANGED = 'Bea Lin asked something else while you were writing. Nothing was sent.';
const replies = () => screen.getAllByRole<HTMLTextAreaElement>('textbox', { name: REPLY });
const kept = () =>
  replies()
    .filter((b) => b.readOnly)
    .map((b) => b.value);
const box = () => replies().filter((b) => !b.readOnly);
const bodies = (end: string) => fake.calls.filter((c) => c.method !== 'GET' && c.path.endsWith(end)).map((c) => c.body as Record<string, unknown>);
const open = async (opts: Parameters<typeof renderApp>[1] = {}, path = '/submissions/m1/respond') => {
  const app = renderApp(path, opts);
  const user = userEvent.setup();
  return { ...app, user, input: await screen.findByRole('textbox', { name: path.endsWith('respond') ? REPLY : /title/i }) };
};
const newQuestion = async (sentence = CHANGED) => {
  expect(await screen.findByText('“May we close this request?”')).toBeInTheDocument();
  expect(await screen.findByText(sentence)).toBeInTheDocument();
  expect(box().map((b) => b.value)).toEqual(['']);
  expect(request().stage).toBe('moreInfo');
  expect(request().answers['info.response']).toBeUndefined();
};

describe('the question changes while the reply is being written', () => {
  it('Send at once: nothing is sent, the words are kept, the new question is on the page', async () => {
    const { container, user, input } = await open({ debounceMs: 60_000 });
    takeBack();
    askB();
    await user.type(input, 'Yes, go on.');
    await user.click(screen.getByRole('button', { name: SEND }));
    await newQuestion();
    expect(kept()).toEqual(['Yes, go on.']);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    // The new question is answered as any other, and says which one it is for.
    await user.type(box()[0]!, 'No, keep it.');
    await user.click(screen.getByRole('button', { name: SEND }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(bodies('/transitions').at(-1)).toMatchObject({ transitionId: 'respondInfo', answersAskAt: B });
    expect(request().answers['info.response']).toBe('No, keep it.');
  });

  it('after the first save: the next word finds it out without Send, and the whole reply is kept, also what was saved', async () => {
    const { user, input } = await open();
    await user.type(input, 'Yes,');
    await waitFor(() => expect(request().answers['info.response']).toBe('Yes,'));
    takeBack();
    askB();
    await user.type(input, ' go on.');
    await newQuestion();
    expect(kept()[0]).toMatch(/^Yes, /);
    expect(bodies('/transitions')).toHaveLength(0);
    expect(bodies('/answers').every((b) => b['answersAskAt'] === A)).toBe(true);
  });

  it('everything was saved and only Send is pressed: the saved reply is kept too', async () => {
    const { user, input } = await open();
    await user.type(input, 'Yes, go on.');
    await waitFor(() => expect(request().answers['info.response']).toBe('Yes, go on.'));
    takeBack();
    askB();
    await user.click(screen.getByRole('button', { name: SEND }));
    await newQuestion();
    expect(kept()).toEqual(['Yes, go on.']);
  });

  it('a server that only says the version is old: the page reads the question before it saves again', async () => {
    const { user, input } = await open({ debounceMs: 60_000 });
    takeBack();
    askB();
    (fake as unknown as { sameQuestion: () => void }).sameQuestion = () => undefined;
    await user.type(input, 'Yes, go on.');
    await user.click(screen.getByRole('button', { name: SEND }));
    await newQuestion();
    expect(kept()).toEqual(['Yes, go on.']);
    expect(bodies('/answers')).toHaveLength(1);
    expect(bodies('/transitions')).toHaveLength(0);
  });

  it('answered from a second tab and asked again: says that the answers were sent, and keeps what was written here', async () => {
    const { user, input } = await open({ debounceMs: 60_000 });
    move({ stage: 'triage' }, event('h7', 'respondInfo', 'triage'));
    askB();
    await user.type(input, 'Late words.');
    await user.click(screen.getByRole('button', { name: SEND }));
    await newQuestion('Your answers were sent. Bea Lin has asked something new.');
    expect(kept()).toEqual(['Late words.']);
    expect(bodies('/transitions')).toHaveLength(0);
  });

  it.each(['Send', 'a save'])('taken back with nothing new asked, found out by %s: nothing is waiting, and the reply is there to copy', async (by) => {
    const { user, input } = await open();
    await user.type(input, 'Yes, go on.');
    await waitFor(() => expect(request().answers['info.response']).toBe('Yes, go on.'));
    takeBack();
    if (by === 'Send') await user.click(screen.getByRole('button', { name: SEND }));
    else await user.type(input, '!');
    expect(await screen.findByText('Nothing is waiting for you on this request.')).toBeInTheDocument();
    expect(screen.getByText('These words were not sent. Copy them if you still need them.')).toBeInTheDocument();
    expect(kept()).toEqual([by === 'Send' ? 'Yes, go on.' : 'Yes, go on.!']);
    expect(request().stage).toBe('triage');
  });

  it('the request cannot be read when the change is met: nothing is written, and the page finds out when it can', async () => {
    const { user, input } = await open({ retryDelaysMs: [30, 30, 30, 30] });
    takeBack();
    askB();
    (fake as unknown as { sameQuestion: () => void }).sameQuestion = () => undefined;
    fake.failReads = 1;
    await user.type(input, 'Y');
    await newQuestion();
    expect(kept()).toEqual(['Y']);
  });

  it('the form opened while a question is open says which one, and keeps its words when it changes', async () => {
    const { user, input } = await open({}, '/submissions/m1/edit?step=1');
    takeBack();
    askB();
    await user.type(input, '!');
    expect(await screen.findByText(CHANGED)).toBeInTheDocument();
    expect(bodies('/answers')[0]).toMatchObject({ answersAskAt: A });
    expect(request().answers['basics.title']).toBe(COMPLETE_ROUND1['basics.title']);
    const titles = screen.getAllByRole<HTMLTextAreaElement>('textbox', { name: /title/i });
    expect(titles.map((t) => [t.readOnly, t.value])).toEqual([
      [true, `${COMPLETE_ROUND1['basics.title'] as string}!`],
      [false, COMPLETE_ROUND1['basics.title']],
    ]);
  });

  it('a draft names no question', async () => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    const { user, input } = await open({}, '/submissions/d1/edit?step=1');
    await user.type(input, '!');
    await waitFor(() => expect(bodies('/answers')).toHaveLength(1));
    expect(bodies('/answers')[0]).not.toHaveProperty('answersAskAt');
  });
});

it('gone to another page before the answer to Send comes: the person stays there', async () => {
  const { user, input, router } = await open();
  await user.type(input, 'Yes.');
  await waitFor(() => expect(request().answers['info.response']).toBe('Yes.'));
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let letGo: () => void = () => undefined;
  const gate = new Promise<void>((r) => (letGo = r));
  api.defaults.adapter = (async (c: { url?: string }) => {
    if ((c.url ?? '').endsWith('/transitions')) await gate;
    return inner(c as never);
  }) as never;
  await user.click(screen.getByRole('button', { name: SEND }));
  await act(() => router.navigate('/home'));
  expect(router.state.location.pathname).toBe('/home');
  act(letGo);
  await waitFor(() => expect(request().stage).toBe('triage'));
  await act(() => new Promise((r) => setTimeout(r, 100)));
  expect(router.state.location.pathname).toBe('/home');
});

/** The Send is taken, its answer is lost on the way, and the same Send arrives a second time: the server's "Nothing was sent" is then not true. */
const repeatSend = (between: () => void = () => undefined) => {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  api.defaults.adapter = (async (c: { url?: string }) => {
    if ((c.url ?? '').endsWith('/transitions')) {
      await inner(c as never);
      between();
    }
    return inner(c as never);
  }) as never;
};

describe('a Send that was taken and is refused as "the question changed" the second time', () => {
  it('goes to the receipt, and never says that nothing was sent', async () => {
    const { user, input } = await open();
    await user.type(input, 'Yes.');
    await waitFor(() => expect(request().answers['info.response']).toBe('Yes.'));
    repeatSend();
    await user.click(screen.getByRole('button', { name: SEND }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was sent|were not sent/)).toBeNull();
  });

  it('and something new was asked since: says that the answers were sent', async () => {
    const { user, input } = await open();
    await user.type(input, 'Yes.');
    await waitFor(() => expect(request().answers['info.response']).toBe('Yes.'));
    repeatSend(() => {
      askB();
      Object.assign(request(), { earlierInfo: [{ question: 'Look again.', reply: 'Yes.' }] });
    });
    await user.click(screen.getByRole('button', { name: SEND }));
    await newQuestion('Your answers were sent. Bea Lin has asked something new.');
    expect(kept()).toEqual([]);
    expect(screen.queryByText(/Nothing was sent|were not sent/)).toBeNull();
  });

  it('and the request cannot be read then: it says that it cannot tell, and Reload settles it', async () => {
    const { user, input } = await open();
    await user.type(input, 'Yes.');
    await waitFor(() => expect(request().answers['info.response']).toBe('Yes.'));
    repeatSend(() => (fake.failReads = 1));
    await user.click(screen.getByRole('button', { name: SEND }));
    expect(await screen.findByText('We could not tell whether it was sent.')).toBeInTheDocument();
    expect(screen.queryByText(/was not sent|Nothing was sent/)).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Reload$/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your answers were sent' })).toBeInTheDocument();
  });
});

it('a Send that was lost and not taken, and the question replaced meanwhile: Reload keeps the reply, also what was saved', async () => {
  const { user, input } = await open();
  await user.type(input, 'Yes, go on.');
  await waitFor(() => expect(request().answers['info.response']).toBe('Yes, go on.'));
  const undo = loseNextWrite(false);
  await user.click(screen.getByRole('button', { name: SEND }));
  await screen.findByText('We could not tell whether it was sent.');
  undo();
  takeBack();
  askB();
  await user.click(screen.getByRole('button', { name: /^Reload$/ }));
  await newQuestion();
  expect(kept()).toEqual(['Yes, go on.']);
});
