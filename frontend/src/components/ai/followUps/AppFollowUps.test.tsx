import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { FakeAiStaffApi } from '../../../test/fakeAiStaffApi.ts';
import { renderAi } from '../../../test/renderAi.tsx';
import { AppFollowUps } from './AppFollowUps.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeAiStaffApi;
beforeEach(() => {
  fake = new FakeAiStaffApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
type User = ReturnType<typeof userEvent.setup>;
const open = (onSend = vi.fn().mockResolvedValue(undefined)) => ({ onSend, ...renderAi(<AppFollowUps submissionId="r1" requestName="INN-2026-0007" onSend={onSend} />) });
const propose = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: 'Propose follow-up questions with AI' }));
  await screen.findByRole('group', { name: 'Proposed question: Question 1: who owns the data?' });
};
const approvedRow = (label: string) => screen.findByRole('group', { name: `Approved question: ${label}` });
const card = (n: number) => screen.getByRole('group', { name: `Proposed question: Question ${n}: who owns the data?` });

describe('each proposal is shown with its reason and its quote, and decided one by one (AI-1, AI-2)', () => {
  it('asks the AI, then lists every proposal as not approved with its rationale and the words it came from', async () => {
    const user = userEvent.setup();
    open();
    await propose(user);
    expect(fake.writes()[0]).toMatchObject({ path: '/submissions/r1/ai-jobs', body: { task: 'followUps' } });
    for (const n of [1, 2, 3]) {
      const c = card(n);
      expect(within(c).getByText('Proposed by AI, not approved')).toBeInTheDocument();
      expect(within(c).getByText(`Why: Rationale ${n}: the request does not say who owns the data.`)).toBeInTheDocument();
      expect(within(c).getByText(`Quote ${n}: nurses re-enter the steps.`)).toBeInTheDocument();
      expect(within(c).getByRole('button', { name: `Approve: Question ${n}: who owns the data?` })).not.toHaveFocus();
    }
  });

  it('approves one proposal; the others stay proposals and nothing else is decided', async () => {
    const user = userEvent.setup();
    open();
    await propose(user);
    await user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
    await waitFor(() => expect(screen.queryByRole('group', { name: /Proposed question: Question 1/ })).toBeNull());
    expect(fake.writes().at(-1)).toMatchObject({ path: '/submissions/r1/follow-ups/proposals/sg-fu-1/decision', body: { decision: 'accept', expectedVersion: 5 } });
    expect(card(2)).toBeInTheDocument();
    expect(card(3)).toBeInTheDocument();
    expect(screen.getByText('Approved, not sent')).toBeInTheDocument();
  });

  it('edits a proposal before approving it, and marks it as edited by the analyst', async () => {
    const user = userEvent.setup();
    open();
    await propose(user);
    await user.click(within(card(2)).getByRole('button', { name: /^Edit:/ }));
    const box = await screen.findByRole('textbox', { name: /The question/ });
    await user.clear(box);
    await user.type(box, 'Who is the data owner at the clinic?');
    await user.click(screen.getByRole('button', { name: 'Approve my edited question' }));
    await waitFor(() => expect(fake.writes().at(-1)?.body).toMatchObject({ decision: 'edit', edited: { label: 'Who is the data owner at the clinic?', type: 'longText' }, expectedVersion: 5 }));
    expect(await screen.findByText('Who is the data owner at the clinic?')).toBeInTheDocument();
    expect(screen.getByText('Edited by you')).toBeInTheDocument();
  });

  it('rejects a proposal and it is gone, never approved', async () => {
    const user = userEvent.setup();
    open();
    await propose(user);
    await user.click(within(card(3)).getByRole('button', { name: /^Reject:/ }));
    await waitFor(() => expect(screen.queryByRole('group', { name: /Proposed question: Question 3/ })).toBeNull());
    expect(fake.writes().at(-1)?.body).toMatchObject({ decision: 'reject' });
    expect(screen.queryByText('Approved, not sent')).toBeNull();
  });
});

describe('an approved question that was not sent can be withdrawn (QA finding 3)', () => {
  it('asks first, withdraws it on confirm, and it is gone from the list and cannot be selected to send', async () => {
    const user = userEvent.setup();
    open();
    await propose(user);
    await user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
    const row = await approvedRow('Question 1: who owns the data?');
    await user.click(within(row).getByRole('button', { name: 'Withdraw approved: Question 1: who owns the data?' }));
    expect(fake.writes().at(-1)?.path).not.toMatch(/withdraw/);
    await user.click(within(row).getByRole('button', { name: 'Yes, withdraw: Question 1: who owns the data?' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Approved question: Question 1: who owns the data?' })).toBeNull());
    expect(fake.writes().at(-1)).toMatchObject({ method: 'POST', path: expect.stringMatching(/\/follow-ups\/[^/]+\/withdraw$/), body: { expectedVersion: expect.any(Number) } });
    expect(screen.getByText('The question was withdrawn. It will not be sent.')).toBeInTheDocument();
  });

  it('keeps the question when the person changes their mind', async () => {
    const user = userEvent.setup();
    open();
    await propose(user);
    await user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
    const row = await approvedRow('Question 1: who owns the data?');
    await user.click(within(row).getByRole('button', { name: 'Withdraw approved: Question 1: who owns the data?' }));
    await user.click(within(row).getByRole('button', { name: 'Keep: Question 1: who owns the data?' }));
    expect(fake.writes().some((c) => /withdraw/.test(c.path))).toBe(false);
    expect(within(row).getByRole('checkbox')).toBeInTheDocument();
  });
});

describe('only approved questions can be sent, and sending needs a message (D-44)', () => {
  it('offers no way to select a proposal; an approved question can be selected', async () => {
    const user = userEvent.setup();
    open();
    await propose(user);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    await user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
    expect(within(await approvedRow('Question 1: who owns the data?')).getByRole('checkbox', { name: 'Send this question' })).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });

  it('sends the selected approved questions with the message, and nothing else', async () => {
    const user = userEvent.setup();
    const { onSend } = open();
    await propose(user);
    await user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
    await user.click(within(await approvedRow('Question 1: who owns the data?')).getByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Send 1 question to the submitter' })).toHaveAttribute('aria-disabled', 'true');
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'A few more details, please.');
    await user.click(screen.getByRole('button', { name: 'Send 1 question to the submitter' }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith(['fu.1'], 'A few more details, please.'));
  });

  it('says why Send is not available when nothing is selected', async () => {
    const user = userEvent.setup();
    open();
    await propose(user);
    await user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
    await screen.findByRole('checkbox');
    expect(screen.getByText('Select at least one approved question to send.')).toBeInTheDocument();
  });

  it('lists sent and answered questions as read only, with no checkbox', async () => {
    fake.followUps.followUps = [
      { id: 'fu.9', label: 'Sent one', type: 'longText', status: 'sent', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z' },
      { id: 'fu.8', label: 'Answered one', type: 'longText', status: 'answered', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z', answer: { cannotAnswer: true } },
    ];
    open();
    expect(await screen.findByText('Sent one')).toBeInTheDocument();
    expect(screen.getByText('Sent, waiting for an answer')).toBeInTheDocument();
    expect(screen.getByText('Answered: the submitter can\'t answer this')).toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('keeps the page and says so when sending fails', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockRejectedValue(new Error('The server could not do that.'));
    open(onSend);
    await propose(user);
    await user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
    await user.click(within(await approvedRow('Question 1: who owns the data?')).getByRole('checkbox'));
    await user.type(screen.getByRole('textbox', { name: /Message to the submitter/ }), 'Please answer.');
    await user.click(screen.getByRole('button', { name: 'Send 1 question to the submitter' }));
    expect(await screen.findByText(/The server could not do that\./)).toBeInTheDocument();
    expect(within(await approvedRow('Question 1: who owns the data?')).getByRole('checkbox')).toBeChecked();
    expect(screen.getByRole('textbox', { name: /Message to the submitter/ })).toHaveValue('Please answer.');
  });
});

describe('when the AI is not available nothing is lost', () => {
  it('says so in words, keeps approved questions, and offers Try again', async () => {
    fake.followUps.followUps = [{ id: 'fu.7', label: 'Kept one', type: 'longText', status: 'approved', editedByAnalyst: false, approvedBy: 'Bea Lin', approvedAt: '2026-12-05T09:00:00.000Z' }];
    fake.outcome = 'unreachable';
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Propose follow-up questions with AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The AI service could not be reached.');
    expect(within(await approvedRow('Kept one')).getByRole('checkbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('has no axe violations with proposals and approved questions', async () => {
    const user = userEvent.setup();
    const { container } = open();
    await propose(user);
    await user.click(within(card(1)).getByRole('button', { name: /^Approve:/ }));
    await screen.findByRole('checkbox');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('a follow-up job that ends with nothing usable says so', () => {
  it('tells the person the AI could not make questions, and offers to try again', async () => {
    fake.outcome = 'empty';
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Propose follow-up questions with AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not produce follow-up questions from this request');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
