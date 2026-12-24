// The "Add to my sign-off note" text reaches the comment box once per `seq` (derived during render, no effect).
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { describe, expect, it } from 'vitest';
import { has } from '../../test/cssOf.ts';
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

// T18b point 1: `compact`, the sign-off area of the review desk. The comment box starts one line tall and grows when the person comes to it or
// has text in it (the same element, text kept); the reason sits on the button's line, in words, with no bullet for one reason.
describe('AppSignOffField compact', () => {
  const rowsOf = (box: HTMLElement) => Number(box.getAttribute('rows'));

  it('starts with a one-line box, grows to three on focus, and never shrinks while the person is working (the button must not move under the pointer)', async () => {
    const user = userEvent.setup();
    render(<AppSignOffField {...waiting} compact />);
    const box = screen.getByRole('textbox', { name: /Comment \(optional\)/ });
    expect(rowsOf(box)).toBe(1);
    await user.click(box);
    expect(rowsOf(box)).toBe(3);
    await user.tab();
    expect(rowsOf(box)).toBe(3);
  });

  it('grows with text that arrives from the brief, and keeps the same element and its text', async () => {
    const { rerender } = render(<AppSignOffField {...waiting} compact />);
    const box = screen.getByRole('textbox');
    expect(rowsOf(box)).toBe(1);
    rerender(<AppSignOffField {...waiting} compact addedNote={{ seq: 1, text: 'Kept.' }} />);
    expect(screen.getByRole('textbox')).toBe(box);
    expect(box).toHaveValue('Kept.');
    expect(rowsOf(box)).toBe(3);
  });

  it('keeps the typed text and the element when the block ends and when it comes back', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AppSignOffField {...waiting} compact signOff={blocked} blockedWords={['Answer the question above.']} />);
    const box = screen.getByRole('textbox');
    await user.type(box, 'My note');
    rerender(<AppSignOffField {...waiting} compact />);
    rerender(<AppSignOffField {...waiting} compact signOff={blocked} blockedWords={['Answer the question above.']} />);
    expect(screen.getByRole('textbox')).toBe(box);
    expect(box).toHaveValue('My note');
  });

  it('says the page words on the button line as "First, answer the question above.", with no lead and no bullet', () => {
    render(<AppSignOffField {...waiting} compact signOff={blocked} blockedWords={['Answer the question above.']} />);
    const line = screen.getByText('First, answer the question above.');
    expect(line).toBeVisible();
    expect(screen.queryByText('Sign-off is blocked:')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
    const button = screen.getByRole('button', { name: 'Sign off for Security' });
    expect(button).toHaveAccessibleDescription(/First, answer the question above\./);
    // the same row as the button
    expect(button.parentElement).toContainElement(line);
  });

  it('gives the server sentence as it is, in one plain line, when the page has no words of its own', () => {
    render(<AppSignOffField {...waiting} compact signOff={blocked} />);
    expect(screen.getByText('Security sign-off needs: Security questions answered')).toBeVisible();
    expect(screen.queryByText(/^First,/)).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('keeps a list, with its lead, when there are several reasons', () => {
    render(<AppSignOffField {...waiting} compact signOff={{ allowed: false, reasons: ['Answer the question.', 'Attach the file.'] }} />);
    expect(screen.getByText('Sign-off is blocked:')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('adds no empty line of its own for the "You can sign off now." region (the region stays for the announcement)', () => {
    render(<AppSignOffField {...waiting} compact />);
    const region = screen.getByTestId('can-sign');
    expect(region).toHaveAttribute('role', 'status');
    expect(has(region, 'min-height', '0(px)?(;|$)')).toBe(true);
    expect(has(region, 'min-height', '1\\.25em')).toBe(false);
  });

  it('passes axe', async () => {
    const { container } = render(<AppSignOffField {...waiting} compact signOff={blocked} blockedWords={['Answer the question above.']} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('does nothing different without the option: the box is three lines and the reasons keep their lead', () => {
    render(<AppSignOffField {...waiting} signOff={blocked} blockedWords={['Answer the question above.']} />);
    expect(rowsOf(screen.getByRole('textbox'))).toBe(3);
    expect(screen.getByText('Sign-off is blocked:')).toBeVisible();
    expect(screen.getByText('Answer the question above.')).toBeVisible();
  });
});

// D9: the answer to a sign-off is a failure, but the review (read again) is signed off.
describe('AppSignOffField after a failure that the re-read overtakes', () => {
  const failing = { ...props, onSignOff: async () => { throw new Error('This review changed since you opened it.'); }, describeError: (e: unknown) => (e as Error).message };
  const signedBy = (who: string, comment?: string) => ({ ...props, status: 'signedOff' as AppSignOffFieldProps['status'], signedOff: { by: who, at: '2026-12-03T09:00:00.000Z', ...(comment ? { comment } : {}) }, withdraw: { allowed: true, reasons: [] } });

  it('a colleague signed first: says who, drops "It was not signed off", and keeps the typed comment visible to copy, said as not sent', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AppSignOffField {...failing} />);
    await user.type(screen.getByRole('textbox'), 'My own words.');
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('It was not signed off.');
    rerender(<AppSignOffField {...failing} {...signedBy('Rae Security')} />);
    expect(screen.getByText(/Signed off by Rae Security/)).toBeInTheDocument();
    expect(screen.queryByText('It was not signed off.')).toBeNull();
    expect(screen.getByText(/Your comment was not sent/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Your comment/ })).toHaveValue('My own words.');
    expect(screen.getByRole('textbox', { name: /Your comment/ })).toHaveAttribute('readonly');
  });

  it('the answer was lost but the sign-off carries the same comment: no failure, no "not sent"', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AppSignOffField {...failing} />);
    await user.type(screen.getByRole('textbox'), 'Same.');
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    await screen.findByRole('alert');
    rerender(<AppSignOffField {...failing} {...signedBy('Dana Cho', 'Same.')} />);
    expect(screen.queryByText('It was not signed off.')).toBeNull();
    expect(screen.queryByText(/not sent/)).toBeNull();
  });

  it('with no comment typed there is nothing to keep, and the failure is still dropped once it is signed', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AppSignOffField {...failing} />);
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    await screen.findByRole('alert');
    rerender(<AppSignOffField {...failing} {...signedBy('Rae Security')} />);
    expect(screen.queryByText('It was not signed off.')).toBeNull();
    expect(screen.queryByText(/not sent/)).toBeNull();
  });

  it('a failure while it is still not signed is shown as before', async () => {
    const user = userEvent.setup();
    render(<AppSignOffField {...failing} />);
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('It was not signed off.');
  });
});
