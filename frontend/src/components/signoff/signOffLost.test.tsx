// The sign-off field after a lost answer, and when the page reads it as signed by someone else; the misroute flag when it cannot be sent any more.
import type { ReviewActionState } from '@intake/shared/api/review';
import type { MisrouteFlagView } from '@intake/shared/api/workspace';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppFlagMisrouted, type AppFlagMisroutedProps } from '../flags/AppFlagMisrouted.tsx';
import { AppSignOffField, type AppSignOffFieldProps } from './AppSignOffField.tsx';

const props: AppSignOffFieldProps = {
  domainLabel: 'Security',
  requestName: 'INN-1',
  status: 'waiting' as AppSignOffFieldProps['status'],
  closed: false,
  signOff: { allowed: true, reasons: [] },
  withdraw: { allowed: true, reasons: [] },
  onSignOff: async () => {
    throw new AxiosError('Network Error', 'ERR_NETWORK');
  },
  onWithdraw: async () => undefined,
  describeError: String,
};
const signedBy = (who: string, comment?: string): Partial<AppSignOffFieldProps> => ({
  status: 'signedOff' as AppSignOffFieldProps['status'],
  signedOff: { by: who, at: '2026-12-03T09:00:00.000Z', ...(comment ? { comment } : {}) },
});
const LOST = 'We could not tell whether it was signed off.';

describe('AppSignOffField, lost answer', () => {
  it('a read that shows it signed ends the doubt for good: a later withdrawal does not bring the old notice back', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AppSignOffField {...props} />);
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    rerender(<AppSignOffField {...props} {...signedBy('Dana Cho')} />);
    expect(screen.queryByText(LOST)).toBeNull();
    // Withdrawn later: it is simply waiting again, with nothing left over from before.
    rerender(<AppSignOffField {...props} />);
    expect(screen.queryByText(LOST)).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign off for Security' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('a colleague signed while a comment was typed: the comment is shown as not sent, with the words to copy', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AppSignOffField {...props} />);
    await user.type(screen.getByRole('textbox'), 'My own words.');
    rerender(<AppSignOffField {...props} {...signedBy('Rae Security')} />);
    expect(screen.getByText(/Signed off by Rae Security/)).toBeInTheDocument();
    expect(screen.getByText(/Your comment was not sent/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Your comment/ })).toHaveValue('My own words.');
  });
});

describe('AppFlagMisrouted, when it cannot be sent any more', () => {
  const allowed: ReviewActionState = { allowed: true, reasons: [] };
  const base = (over: Partial<AppFlagMisroutedProps> = {}): AppFlagMisroutedProps => ({
    domainLabel: 'Security',
    requestName: 'INN-1',
    flags: [],
    action: allowed,
    onFlag: async () => undefined,
    describeError: () => 'failed',
    ...over,
  });
  const mine = { id: 'f1', status: 'open', reason: 'Clinical.', by: { oid: 'o1', name: 'Rae Security' }, at: '2026-12-01T09:00:00.000Z' } as MisrouteFlagView;
  const BUTTON = 'Not for Security? Flag as misrouted…';

  /** The page changes what the server allows while the box is open (a read that overtakes it). */
  const Host = ({ later }: { later: Partial<AppFlagMisroutedProps> }) => {
    const [changed, setChanged] = useState(false);
    return (
      <>
        <button onClick={() => setChanged(true)}>Server says otherwise</button>
        <AppFlagMisrouted {...base(changed ? later : {})} />
      </>
    );
  };

  it('the action became unavailable for another reason: the box stays with the words in it, and says why it cannot be sent', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host later={{ action: { allowed: false, reasons: ['The review is closed.'] } }} />);
    await user.click(screen.getByRole('button', { name: BUTTON }));
    await user.type(await screen.findByRole('textbox'), 'This is not ours.');
    fireEvent.click(screen.getByText('Server says otherwise'));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByRole('textbox')).toHaveValue('This is not ours.');
    expect(within(dialog).getByText(/It cannot be sent now\. The review is closed\./)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /^Send flag/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it("the person's own flag is there (it was taken after all): the box closes", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Host later={{ flags: [mine], action: { allowed: false, reasons: ['Already flagged.'] } }} />);
    await user.click(screen.getByRole('button', { name: BUTTON }));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByText('Server says otherwise'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
