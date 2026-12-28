// A domain withdraws its sign-off while the page is open and signs again: after Reload the page shows what the server holds now, so the decision
// can be recorded ("Governance is blocked." does not outlive a fresh read).
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });

const withdraw = () => {
  Object.assign(fake().of('security'), { status: 'awaiting', reviewer: undefined, signedOffAt: undefined });
  // a sign-off touches only the domain's review: the request's version does not move
};
const signAgain = () => {
  Object.assign(fake().of('security'), { status: 'signedOff', reviewer: 'Someone Else', signedOffAt: '2026-12-03T09:00:00.000Z' });
  // a sign-off touches only the domain's review: the request's version does not move
};

describe('a sign-off withdrawn while the page is open', () => {
  it('after the domain signs again, Reload (once, or twice) makes recording possible', async () => {
    const user = userEvent.setup();
    inGovernance();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    withdraw();
    await user.click(record());
    expect((await screen.findAllByText('Governance is blocked.')).length).toBeGreaterThan(0);
    await user.click(screen.getAllByRole('button', { name: 'Reload' })[0]!);
    await waitFor(() => expect(screen.getAllByText(/Waiting for Security\./).length).toBeGreaterThan(0));
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    signAgain();
    await user.click(screen.getAllByRole('button', { name: 'Reload' })[0]!);
    await waitFor(() => expect(record()).not.toHaveAttribute('aria-disabled', 'true'));
    expect(screen.queryByText('Governance is blocked.')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Approved' })).toBeChecked();
  });
});
