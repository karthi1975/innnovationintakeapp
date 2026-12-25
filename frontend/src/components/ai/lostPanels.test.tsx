/**
 * The AI staff panels when an answer is lost, and when it is refused. A lost answer says it could not tell (it may have been done), keeps what was
 * typed, and offers Reload, after which the person can go on. A refusal still says it was not done, with the reason.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderAi } from '../../test/renderAi.tsx';
import { ReadAgainProvider } from '../reviewer/ReadAgainProvider.tsx';
import { AppFollowUps } from './followUps/AppFollowUps.tsx';
import { AppDraftAnalysis } from './scoring/AppDraftAnalysis.tsx';

let fake: FakeAiStaffApi;
let undo: (() => void) | null = null;
beforeEach(() => {
  fake = new FakeAiStaffApi();
  fake.install();
});
afterEach(() => {
  undo?.();
  undo = null;
  fake.uninstall();
});

const UNTRUE = /not saved|not done|Nothing was (sent|changed)/i;
type User = ReturnType<typeof userEvent.setup>;
const sendLabel = 'Send 1 question to the submitter';
const card = (n: number) => screen.getByRole('group', { name: `Proposed question: Question ${n}: who owns the data?` });

async function proposeAndApprove(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Propose follow-up questions with AI' }));
  await screen.findByRole('group', { name: 'Proposed question: Question 1: who owns the data?' });
  return () => user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
}
async function readyToSend(user: User) {
  const approve = await proposeAndApprove(user);
  await approve();
  await user.click(within(await screen.findByRole('group', { name: 'Approved question: Question 1: who owns the data?' })).getByRole('checkbox'));
  await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Please answer.');
}

describe('AppFollowUps, sending', () => {
  it('a lost answer says it could not tell, keeps the words, and Reload lets the person send again', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK')).mockResolvedValue(undefined);
    renderAi(<AppFollowUps submissionId="r1" requestName="INN-2026-0007" onSend={onSend} />);
    await readyToSend(user);
    await user.click(screen.getByRole('button', { name: sendLabel }));
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    expect(screen.queryByText(UNTRUE)).toBeNull();
    expect(screen.getByRole('textbox', { name: /Message to the submitter/ })).toHaveValue('Please answer.');
    // A way forward: Reload reads again, clears the doubt, and Send works again with the same words.
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was done.')).toBeNull());
    await user.click(screen.getByRole('button', { name: sendLabel }));
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(2));
    expect(onSend).toHaveBeenLastCalledWith(['fu.1'], 'Please answer.');
  });

  it('a definite refusal still says it was not done, with the reason, and Nothing was sent', async () => {
    const user = userEvent.setup();
    const refused = new AxiosError(
      'x',
      '422',
      undefined,
      {},
      { data: { error: { code: 'VALIDATION', message: 'The message is too long.' } }, status: 422, statusText: '', headers: {}, config: {} as never },
    );
    renderAi(<AppFollowUps submissionId="r1" requestName="INN-2026-0007" onSend={vi.fn().mockRejectedValue(refused)} />);
    await readyToSend(user);
    await user.click(screen.getByRole('button', { name: sendLabel }));
    expect(await screen.findByText('That was not done.')).toBeInTheDocument();
    expect(screen.getByText(/The message is too long\. Nothing was sent\./)).toBeInTheDocument();
    expect(screen.queryByText('We could not tell whether it was done.')).toBeNull();
  });
});

describe('AppFollowUps, deciding on a proposal', () => {
  it('a lost answer says it could not tell and does not say nothing was changed', async () => {
    const user = userEvent.setup();
    renderAi(<AppFollowUps submissionId="r1" requestName="INN-2026-0007" onSend={vi.fn()} />);
    const approve = await proposeAndApprove(user);
    undo = loseNextWrite(true);
    await approve();
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    expect(screen.queryByText(UNTRUE)).toBeNull();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('a definite refusal still says it was not done, with the reason', async () => {
    const user = userEvent.setup();
    renderAi(<AppFollowUps submissionId="r1" requestName="INN-2026-0007" onSend={vi.fn()} />);
    const approve = await proposeAndApprove(user);
    fake.followUps.version += 1;
    await approve();
    expect(await screen.findByText('That was not done.')).toBeInTheDocument();
    expect(screen.queryByText('We could not tell whether it was done.')).toBeNull();
  });
});

describe('AppDraftAnalysis, confirming', () => {
  const draft = async (user: User) => {
    renderAi(<AppDraftAnalysis submissionId="r1" domain="security" requestName="INN-2026-0007" />);
    await user.click(await screen.findByRole('button', { name: 'Draft a score for Security with AI' }));
    await screen.findByText('Draft, not confirmed');
  };

  it('a lost answer says it could not tell, offers Reload, and the draft is still there to confirm', async () => {
    const user = userEvent.setup();
    await draft(user);
    undo = loseNextWrite(false);
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    expect(screen.queryByText(UNTRUE)).toBeNull();
    expect(screen.getByText('Draft, not confirmed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was done.')).toBeNull());
    expect(screen.getByRole('button', { name: 'Confirm the score for Security' })).toBeInTheDocument();
  });

  it('a definite refusal still says it was not done, with the reason', async () => {
    const user = userEvent.setup();
    await draft(user);
    fake.score.confirm = { allowed: false, reasons: [] };
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    expect(await screen.findByText('That was not done.')).toBeInTheDocument();
    expect(screen.getByText(/Only a reviewer of Security confirms this score\./)).toBeInTheDocument();
    expect(screen.queryByText('We could not tell whether it was done.')).toBeNull();
  });
});

describe('Reload in an AI panel keeps what is typed elsewhere on the page', () => {
  it('leaves a box outside the panel as it was', async () => {
    const user = userEvent.setup();
    renderAi(
      <ReadAgainProvider>
        <label>
          Notes elsewhere
          <input />
        </label>
        <AppFollowUps submissionId="r1" requestName="INN-2026-0007" onSend={vi.fn()} />
      </ReadAgainProvider>,
    );
    const approve = await proposeAndApprove(user);
    await user.type(screen.getByRole('textbox', { name: 'Notes elsewhere' }), 'my own notes');
    undo = loseNextWrite(true);
    await approve();
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was done.')).toBeNull());
    expect(screen.getByRole('textbox', { name: 'Notes elsewhere' })).toHaveValue('my own notes');
  });
});
