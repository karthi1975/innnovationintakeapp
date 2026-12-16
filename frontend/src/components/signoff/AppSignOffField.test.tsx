// The "Add to my sign-off note" text reaches the comment box once per `seq` (derived during render, no effect).
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AppSignOffField, type AppSignOffFieldProps } from './AppSignOffField.tsx';

const props: AppSignOffFieldProps = {
  domainLabel: 'Security',
  requestName: 'INN-1',
  status: 'waiting' as AppSignOffFieldProps['status'],
  closed: false,
  signOff: { allowed: true, reasons: [] },
  withdraw: { allowed: false, reasons: [] },
  onSignOff: async () => undefined,
  onWithdraw: async () => undefined,
  describeError: String,
};

describe('AppSignOffField addedNote', () => {
  it('appends a new seq once, never again for the same seq, and keeps typed text', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AppSignOffField {...props} />);
    const box = screen.getByRole('textbox');
    await user.type(box, 'Mine.');
    rerender(<AppSignOffField {...props} addedNote={{ seq: 1, text: 'First.' }} />);
    expect(box).toHaveValue('Mine.\nFirst.');
    rerender(<AppSignOffField {...props} addedNote={{ seq: 1, text: 'First.' }} />);
    rerender(<AppSignOffField {...props} addedNote={{ seq: 1, text: 'First.' }} />);
    expect(box).toHaveValue('Mine.\nFirst.');
    await user.type(box, ' Edit.');
    rerender(<AppSignOffField {...props} addedNote={{ seq: 1, text: 'First.' }} />);
    expect(box).toHaveValue('Mine.\nFirst. Edit.');
    rerender(<AppSignOffField {...props} addedNote={{ seq: 2, text: 'Second.' }} />);
    expect(box).toHaveValue('Mine.\nFirst. Edit.\nSecond.');
  });
});
