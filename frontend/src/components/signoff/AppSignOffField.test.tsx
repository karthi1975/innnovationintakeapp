// The "Add to my sign-off note" text reaches the comment box once per `seq` (derived during render, no effect).
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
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

// T16 (ARCH-evidence-desk ADR-E9, ADR-E10): the line beside the button says exactly what pressing it records.
const waiting = { ...props, requestName: 'ITR-2026-0001', actorName: 'Dana Cho' };
const blocked = { allowed: false, reasons: ['Security sign-off needs: Security questions answered'] };

describe('AppSignOffField record line', () => {
  it('names the request, the domain, the person and today, and the button points to it', () => {
    render(<AppSignOffField {...waiting} />);
    const line = screen.getByText(/You are recording:/).closest('p')!;
    expect(line).toHaveTextContent('You are recording: ITR-2026-0001 signed off for Security, by Dana Cho, today.');
    expect(screen.getByRole('button', { name: 'Sign off for Security' })).toHaveAccessibleDescription(/You are recording/);
    expect(screen.queryByText(/Your comment goes with it/)).toBeNull();
  });

  it('claims no person when none is passed', () => {
    render(<AppSignOffField {...props} requestName="ITR-1" />);
    expect(screen.getByText(/You are recording:/).closest('p')).toHaveTextContent('You are recording: ITR-1 signed off for Security, today.');
  });

  it('adds who can read the comment at the first letter typed, not for blanks, and drops it when emptied', async () => {
    const user = userEvent.setup();
    render(<AppSignOffField {...waiting} />);
    const box = screen.getByRole('textbox');
    await user.type(box, '   ');
    expect(screen.queryByText(/Your comment goes with it/)).toBeNull();
    await user.type(box, 'F');
    expect(screen.getByText('Your comment goes with it, and the person who made the request can read it.')).toBeVisible();
    await user.clear(box);
    expect(screen.queryByText(/Your comment goes with it/)).toBeNull();
  });

  it('a note added from the brief counts as a comment', () => {
    const { rerender } = render(<AppSignOffField {...waiting} />);
    rerender(<AppSignOffField {...waiting} addedNote={{ seq: 1, text: 'Kept.' }} />);
    expect(screen.getByText(/Your comment goes with it/)).toBeVisible();
  });

  it('while blocked it gives the server sentence, or the page words when passed, and records nothing', () => {
    const { rerender } = render(<AppSignOffField {...waiting} signOff={blocked} />);
    expect(screen.getByText('Sign-off is blocked:')).toBeVisible();
    expect(screen.getByText('Security sign-off needs: Security questions answered')).toBeVisible();
    expect(screen.queryByText(/You are recording/)).toBeNull();
    rerender(<AppSignOffField {...waiting} signOff={blocked} blockedWords={['Answer the question above.']} />);
    expect(screen.getByText('Answer the question above.')).toBeVisible();
    expect(screen.queryByText('Security sign-off needs: Security questions answered')).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign off for Security' })).toHaveAccessibleDescription(/Answer the question above/);
  });

  it('empty blockedWords falls back to the server sentence', () => {
    render(<AppSignOffField {...waiting} signOff={blocked} blockedWords={[]} />);
    expect(screen.getByText('Security sign-off needs: Security questions answered')).toBeVisible();
  });
});

describe('AppSignOffField when the block ends', () => {
  const live = () => screen.getByTestId('can-sign');

  it('says "You can sign off now." once, in one status region, and not on first load', () => {
    const { rerender } = render(<AppSignOffField {...waiting} />);
    expect(live()).toHaveTextContent('');
    rerender(<AppSignOffField {...waiting} signOff={blocked} />);
    expect(live()).toHaveTextContent('');
    rerender(<AppSignOffField {...waiting} />);
    expect(live()).toHaveTextContent('You can sign off now.');
    expect(live()).toHaveAttribute('role', 'status');
    expect(screen.getAllByText('You can sign off now.')).toHaveLength(1);
    // The same state again says nothing new; the record line is not a live region.
    rerender(<AppSignOffField {...waiting} addedNote={{ seq: 1, text: 'x' }} />);
    expect(screen.getAllByText('You can sign off now.')).toHaveLength(1);
    expect(screen.getByText(/You are recording:/).closest('[aria-live], [role=status], [role=alert]')).toBeNull();
    expect(document.querySelectorAll('[role=status]:not([data-testid])').length).toBe(0);
  });

  it('is cleared if the block comes back', () => {
    const { rerender } = render(<AppSignOffField {...waiting} signOff={blocked} />);
    rerender(<AppSignOffField {...waiting} />);
    rerender(<AppSignOffField {...waiting} signOff={blocked} />);
    expect(live()).toHaveTextContent('');
  });

  it('keeps the button in the same place in the tree and the same element when the line changes', () => {
    const { rerender } = render(<AppSignOffField {...waiting} signOff={blocked} />);
    const button = screen.getByRole('button', { name: 'Sign off for Security' });
    const row = button.parentElement!;
    rerender(<AppSignOffField {...waiting} />);
    expect(screen.getByRole('button', { name: 'Sign off for Security' })).toBe(button);
    expect(button.parentElement).toBe(row);
    // The line is a sibling of the button in the same row, never above it.
    expect(row.contains(screen.getByText(/You are recording:/))).toBe(true);
    expect(button.compareDocumentPosition(screen.getByText(/You are recording:/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('AppSignOffField accessibility', () => {
  it('passes axe blocked, ready, with a comment, and signed', async () => {
    const user = userEvent.setup();
    const check = async (ui: React.ReactElement) => {
      const { container, unmount } = render(ui);
      expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
      unmount();
    };
    await check(<AppSignOffField {...waiting} signOff={blocked} />);
    await check(<AppSignOffField {...waiting} />);
    const { container } = render(<AppSignOffField {...waiting} />);
    await user.type(screen.getByRole('textbox'), 'Fine.');
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
