/** The reply when the answer to Send is lost (S29, S43): the page says it cannot tell, sends nothing twice, and Reload settles it. */
import { onlineManager } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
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
