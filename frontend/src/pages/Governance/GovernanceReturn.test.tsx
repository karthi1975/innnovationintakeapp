/** Ways out of a stuck page: Reload beside a lost reopen (box open or closed), Reload in the blocked notice, and nothing stale on a return to governance. */
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake, signAll } from '../../test/governanceKit.ts';
import { failGets, reread } from '../../test/rereads.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });

describe('a reopen whose answer was lost', () => {
  it('keeps one Reload on offer when the box is closed again with Cancel, and Reload clears it', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().stage = 'decided';
    fake().me = { ...fake().me, oid: 'ada-oid', name: 'Ada Park', roles: ['admin'] };
    fake().dropTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    await user.type(await screen.findByRole('textbox', { name: 'Why is it being reopened?' }), 'Look again.');
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    await screen.findByText(/We could not confirm that it was reopened\./);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText(/We could not confirm that it was reopened\./)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Reload' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/We could not confirm/)).toBeNull());
  });
});

describe('the blocked notice', () => {
  it('offers Reload, which reads the sign-offs again and keeps the choices', async () => {
    const user = userEvent.setup();
    inGovernance();
    Object.assign(fake().of('legal'), { status: 'awaiting' });
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    const blocked = (await screen.findByText('Governance is blocked.')).closest<HTMLElement>('.fui-MessageBar') ?? document.body;
    signAll();
    await user.click(within(blocked).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('Governance is blocked.')).toBeNull());
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
    expect(record()).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('a return to governance', () => {
  it('forgets the old "The decision was recorded.", so a colleague\'s later decision is not shown under it', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    await screen.findByText('The decision was recorded.');
    fake().stage = 'governance';
    await reread(app.client);
    await screen.findByRole('radio', { name: 'Declined' });
    fake().stage = 'decided';
    fake().history.push({
      id: 'h9',
      submissionId: 'r1',
      typeId: 'innovation',
      at: '2026-12-21T10:00:00.000Z',
      actor: { oid: 'ada-oid', name: 'Ada Park' },
      action: 'recordDecision',
      fromStage: 'governance',
      toStage: 'decided',
      visibility: 'all',
    } as never);
    await reread(app.client);
    expect(await screen.findByText(/Someone else recorded a decision while this page was open\./)).toBeInTheDocument();
    expect(screen.queryByText('The decision was recorded.')).toBeNull();
  });
});

describe('a colleague decides while this page holds a choice', () => {
  const colleague = () => {
    fake().stage = 'decided';
    fake().history.push({
      id: 'h9',
      submissionId: 'r1',
      typeId: 'innovation',
      at: '2026-12-21T10:00:00.000Z',
      actor: { oid: 'ada-oid', name: 'Ada Park' },
      action: 'recordDecision',
      fromStage: 'governance',
      toStage: 'decided',
      visibility: 'all',
    } as never);
  };

  it('the refused save reads the request again: the page moves to decided with the colleague note', async () => {
    const user = userEvent.setup();
    inGovernance();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    colleague();
    await user.click(record());
    expect(await screen.findByText(/Someone else recorded a decision while this page was open\./)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('if that read fails, Reload is offered beside the refusal', async () => {
    const user = userEvent.setup();
    inGovernance();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    colleague();
    const undo = failGets(/\/submissions\/r1$/);
    try {
      await user.click(record());
      const alert = (await screen.findByText(/Answers can't be changed while the request is in "Decided"\./)).closest<HTMLElement>('[role=alert]')!;
      expect(within(alert).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    } finally {
      undo();
    }
  });
});

describe('Reload after a lost answer, online', () => {
  it('never shows the form with an enabled "Record decision" on the way to the decided state', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().lostAnswerAfterApplying = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    const note = (await screen.findByText(/We could not confirm that the decision was recorded\./)).closest<HTMLElement>('[role=alert]')!;
    const seen: string[] = [];
    const look = (): void => {
      const b = screen.queryByRole('button', { name: RECORD });
      if (b !== null && b.getAttribute('aria-disabled') !== 'true') seen.push('enabled');
    };
    const watch = new MutationObserver(look);
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    await user.click(within(note).getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('The decision was recorded.')).toBeInTheDocument();
    watch.disconnect();
    expect(seen).toEqual([]);
  });
});

describe('what an unconfirmed step says', () => {
  it('a lost reopen shows only the one notice, with no "It was not done." from the step', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().stage = 'decided';
    fake().me = { ...fake().me, oid: 'ada-oid', name: 'Ada Park', roles: ['admin'] };
    fake().dropTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    await user.type(await screen.findByRole('textbox', { name: 'Why is it being reopened?' }), 'Look again.');
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    await screen.findByText(/We could not confirm that it was reopened\./);
    expect(screen.queryByText('It was not done.')).toBeNull();
    expect(screen.queryByText(/The server did not answer clearly/)).toBeNull();
  });

  it('a settled "could not confirm" does not come back at a later Reload', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    fake().dropTransitionOnce = true;
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    await user.click(within((await screen.findByText(/We could not confirm/)).closest<HTMLElement>('[role=alert]')!).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/We could not confirm/)).toBeNull());
    Object.assign(fake().of('legal'), { status: 'awaiting' });
    await reread(app.client);
    const blocked = (await screen.findByText('Governance is blocked.')).closest<HTMLElement>('.fui-MessageBar') ?? document.body;
    const undo = failGets(/\/submissions\/r1$/);
    try {
      await user.click(within(blocked).getByRole('button', { name: 'Reload' }));
      await act(async () => void (await new Promise((r) => setTimeout(r, 80))));
      expect(screen.queryByText(/We could not confirm/)).toBeNull();
    } finally {
      undo();
    }
  });
});

describe('Reload after a lost answer, offline', () => {
  it('reads nothing, so it says the request could not be read yet and the button stays blocked; back online it settles', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().lostAnswerAfterApplying = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    const note = (await screen.findByText(/We could not confirm that the decision was recorded\./)).closest<HTMLElement>('[role=alert]')!;
    onlineManager.setOnline(false);
    try {
      await user.click(within(note).getByRole('button', { name: 'Reload' }));
      expect(await screen.findByText(/The request could not be read yet\./)).toBeInTheDocument();
      expect(record()).toHaveAttribute('aria-disabled', 'true');
    } finally {
      onlineManager.setOnline(true);
    }
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText('The decision was recorded.')).toBeInTheDocument();
  });
});
