/**
 * T20: `AppFlagMisrouted compact` is the quiet look for the domain review desk (ARCH-evidence-desk ADR-E9): only the quiet button,
 * and "You can still sign off." said once, in the dialog. Without the option nothing changes.
 */
import type { ReviewActionState } from '@intake/shared/api/review';
import type { MisrouteFlagView } from '@intake/shared/api/workspace';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppFlagMisrouted, type AppFlagMisroutedProps } from './AppFlagMisrouted.tsx';

const allowed: ReviewActionState = { allowed: true, reasons: [] };
const flag = (over: Partial<MisrouteFlagView> = {}): MisrouteFlagView =>
  ({ id: 'f1', status: 'open', reason: 'This is a clinical question.', by: { oid: 'o1', name: 'Rae Security' }, at: '2026-12-01T09:00:00.000Z', ...over }) as MisrouteFlagView;

const base = (over: Partial<AppFlagMisroutedProps> = {}): AppFlagMisroutedProps => ({
  domainLabel: 'Security',
  requestName: 'INN-1',
  flags: [],
  action: allowed,
  onFlag: async () => undefined,
  describeError: () => 'failed',
  ...over,
});

const SENTENCE = 'If Security should not review this request, tell the business analyst. You can still sign off.';
const BUTTON = 'Not for Security? Flag as misrouted…';

describe('AppFlagMisrouted, option off', () => {
  it('keeps the sentence above a secondary button and the intro of its dialog', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppFlagMisrouted {...base()} />);
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: BUTTON })).toHaveAttribute('data-variant', 'secondary');
    await user.click(screen.getByRole('button', { name: BUTTON }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/^This sends a message to the business analyst\. Security stays on the request/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/You can still sign off/)).toBeNull();
  });
});

describe('AppFlagMisrouted compact', () => {
  it('shows only a quiet button: the sentence is gone', () => {
    renderWithProviders(<AppFlagMisrouted {...base()} compact />);
    expect(screen.queryByText(SENTENCE)).toBeNull();
    expect(screen.queryByText(/You can still sign off/)).toBeNull();
    expect(screen.getByRole('button', { name: BUTTON })).toHaveAttribute('data-variant', 'ghost');
  });

  it('says "You can still sign off." in the dialog, and the rest of the dialog is as before', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppFlagMisrouted {...base()} compact />);
    await user.click(screen.getByRole('button', { name: BUTTON }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/Security stays on the request until the analyst decides, and governance waits for that answer\./)).toBeInTheDocument();
    expect(within(dialog).getByText(/You can still sign off\./)).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Why does this not belong with your IT domain?' })).toBeInTheDocument();
  });

  it('puts the sent message and the flags on their own full line below the button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppFlagMisrouted {...base({ flags: [flag(), flag({ id: 'f2', status: 'answered' as never, resolution: { kind: 'keep', reason: 'Stays.', by: { oid: 'o2', name: 'Ana Shah' }, at: '2026-12-02T09:00:00.000Z' } as never })] })} compact />);
    const button = screen.getByRole('button', { name: BUTTON });
    const list = screen.getByRole('list', { name: 'Flags you raised' });
    // Not in the button's row: a block of its own, the full width, that does not hold the button.
    const line = list.parentElement as HTMLElement;
    expect(line).not.toContainElement(button);
    expect(has(line, 'align-self', 'stretch')).toBe(true);
    expect(button.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    await user.click(button);
    await user.type(await screen.findByRole('textbox', { name: /Why does this not belong/ }), 'Not ours.');
    await user.click(screen.getByRole('button', { name: 'Send flag on INN-1' }));
    const sent = await screen.findByText(/^Sent to the business analyst\./);
    expect(line).toContainElement(sent);
  });

  it('is still unavailable with its reason when the action is not allowed', () => {
    renderWithProviders(<AppFlagMisrouted {...base({ action: { allowed: false, reasons: ['Someone already signed off.'] } })} compact />);
    const button = screen.getByRole('button', { name: BUTTON });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Someone already signed off.')).toBeInTheDocument();
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<AppFlagMisrouted {...base({ flags: [flag()] })} compact />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AppFlagMisrouted compact, the handler is named in the dialog', () => {
  it('uses the intake coordinator when the definition says so', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppFlagMisrouted {...base({ handler: 'intake coordinator' })} compact />);
    await user.click(screen.getByRole('button', { name: BUTTON }));
    expect(within(await screen.findByRole('alertdialog')).getByText(/tell the intake coordinator|message to the intake coordinator/)).toBeInTheDocument();
  });
});
