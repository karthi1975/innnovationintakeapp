/** M6 (QA-full-review-2026-12-23): Cancel must not look as if it stops a step that is already sent. */
import { FluentProvider } from '@fluentui/react-components';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { AppReasonDialog } from './AppReasonDialog.tsx';

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={utahHealthTheme}>{ui}</FluentProvider>);
const dialog = (onConfirm: () => Promise<void>, onCancel: () => void) =>
  wrap(<AppReasonDialog title="Disqualify" reasonLabel="Why?" confirmLabel="Disqualify it" onCancel={onCancel} onConfirm={onConfirm} />);

describe('Cancel while the step is on its way', () => {
  it('is not available while sending, says why, and does not close the dialog; it works again once the step answered with a refusal', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    let refuse = (): void => undefined;
    const onConfirm = () =>
      new Promise<void>((_, reject) => {
        refuse = () => reject(new Error('No.'));
      });
    dialog(onConfirm, onCancel);
    await user.type(await screen.findByRole('textbox', { name: /Why/ }), 'Because');
    await user.click(screen.getByRole('button', { name: 'Disqualify it' }));
    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    expect(cancel).toHaveAttribute('aria-disabled', 'true');
    expect(cancel).toHaveAccessibleDescription('It is already sent.');
    await user.click(cancel);
    expect(onCancel).not.toHaveBeenCalled();
    refuse();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('after a lost answer it says Close, not Cancel: the step may have been done, and closing does not undo it', async () => {
    const user = userEvent.setup();
    dialog(
      () => Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK')),
      () => undefined,
    );
    await user.type(await screen.findByRole('textbox', { name: /Why/ }), 'Because');
    await user.click(screen.getByRole('button', { name: 'Disqualify it' }));
    expect(await screen.findByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});
