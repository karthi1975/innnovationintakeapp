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
import { has, rulesFor } from '../../test/cssOf.ts';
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

// T18b point 3: the button sat about 6 px above "Assign to me" because the empty line for a sent message was a second row of the column, 12 px
// below the button, which made the whole control taller than the button and the row centred it. Now the control is exactly the button until
// there is something to say below it, and the line is live from the start (a live region must exist before it speaks).
describe('AppFlagMisrouted compact, no empty row under the button', () => {
  it('has no gap between its rows, so the control is as tall as the button', () => {
    renderWithProviders(<AppFlagMisrouted {...base()} compact />);
    const root = screen.getByRole('button', { name: BUTTON }).parentElement as HTMLElement;
    expect(has(root, 'row-gap', '0(px)?')).toBe(true);
  });

  it('keeps the live region from the first render, empty, with no space of its own', () => {
    renderWithProviders(<AppFlagMisrouted {...base()} compact />);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    const line = region.parentElement as HTMLElement;
    expect(has(line, 'margin-top', '[^;]+')).toBe(false);
  });

  it('opens a space above the line only when there is a sent message or flags', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<AppFlagMisrouted {...base({ flags: [flag()] })} compact />);
    expect(has(screen.getByRole('list', { name: 'Flags you raised' }).parentElement as HTMLElement, 'margin-top', '[^;]+')).toBe(true);
    unmount();
    renderWithProviders(<AppFlagMisrouted {...base()} compact />);
    await user.click(screen.getByRole('button', { name: BUTTON }));
    await user.type(await screen.findByRole('textbox', { name: /Why does this not belong/ }), 'Not ours.');
    await user.click(screen.getByRole('button', { name: 'Send flag on INN-1' }));
    const sent = await screen.findByText(/^Sent to the business analyst\./);
    expect(has(sent.closest('[role="status"]')!.parentElement as HTMLElement, 'margin-top', '[^;]+')).toBe(true);
  });

  it('leaves the other look as it was: the gap is still there without the option', () => {
    renderWithProviders(<AppFlagMisrouted {...base()} />);
    const root = screen.getByRole('button', { name: BUTTON }).parentElement as HTMLElement;
    expect(has(root, 'row-gap', '0(px)?')).toBe(false);
  });
});

// T18b point 7: on a phone the button starts its own line, so it is set back to the text's left edge; the other look is not touched.
describe('AppFlagMisrouted compact, aligned with the text on a phone', () => {
  const NARROW = /max-width: 719px/;
  it('pulls the button left by its own padding and edge, on a phone only', () => {
    renderWithProviders(<AppFlagMisrouted {...base()} compact />);
    const button = screen.getByRole('button', { name: BUTTON });
    expect(has(button, 'margin-left', 'calc\\(-1 \\* [^;]+\\)', NARROW)).toBe(true);
    expect(rulesFor(button).some((r) => !NARROW.test(r.media) && /margin-left/.test(r.css))).toBe(false);
  });
  it('does not pull the button of the other look', () => {
    renderWithProviders(<AppFlagMisrouted {...base()} />);
    expect(rulesFor(screen.getByRole('button', { name: BUTTON })).some((r) => /margin-left/.test(r.css))).toBe(false);
  });
});
