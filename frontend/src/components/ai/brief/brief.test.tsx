import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftContextView } from '@intake/shared/api/doors';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../../test/renderWithProviders.tsx';
import { AppDomainBrief, AppDraftContextLine, AppPastComparisons, DIRECT_REASON_TEXT } from './index.ts';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const openTo = (id: string) => `/submissions/${id}/domains/security`;
const ref = (id: string, reference: string, title: string, extra: { outcome?: string } = {}) => ({ id, reference, title, stageLabel: 'Decided', ...extra });

describe('AppDraftContextLine: what the AI was given, in words', () => {
  const line = (context: DraftContextView) => renderWithProviders(<AppDraftContextLine context={context} domainLabel="Security" openTo={openTo} />);

  it('retrieval with visible past requests names each one with an Open link and says no count', () => {
    line({ mode: 'retrieval', reason: 'retrieval', refs: [ref('p1', 'INN-2026-0003', 'Badge printers'), ref('p2', 'INN-2026-0004', 'Shift report')] });
    expect(screen.getByText(/Drafted from this request and past requests Security reviewed\. You can open:/)).toBeInTheDocument();
    expect(screen.getByText(/INN-2026-0003 · Badge printers/)).toBeInTheDocument();
    const open = screen.getByRole('link', { name: 'Open INN-2026-0004 Shift report (opens in a new tab)' });
    expect(open).toHaveAttribute('href', '/submissions/p2/domains/security');
    expect(open).toHaveAttribute('target', '_blank');
    expect(document.body.textContent).not.toMatch(/\b2 past requests/);
  });

  it('retrieval with no visible past requests does not say how many were used', () => {
    line({ mode: 'retrieval', reason: 'retrieval', refs: [] });
    expect(screen.getByText('Drafted from this request and past requests Security reviewed. You cannot open any of them, so none are listed.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d/);
  });

  it.each(Object.entries(DIRECT_REASON_TEXT))('direct, reason %s, says "this request only" and the reason in words', (reason, words) => {
    line({ mode: 'direct', reason: reason as DraftContextView['reason'], refs: [] });
    expect(screen.getByText(`Drafted from this request only. ${words}`)).toBeInTheDocument();
  });

  it('covers every reason the server can send', () => {
    expect(Object.keys(DIRECT_REASON_TEXT).sort()).toEqual([
      'failed',
      'noMatch',
      'notEnabled',
      'notIndexedYet',
      'notPermitted',
      'notSetUp',
      'notTunedYet',
      'requesterTriggered',
      'timeout',
    ]);
  });
});

describe('AppDomainBrief', () => {
  const items = [
    { id: 'b1', text: 'The vendor stores patient notes.', quote: 'stores the notes of each visit' },
    { id: 'b2', text: 'Access is for outside staff.', quote: 'contractors will log in' },
  ];

  it('shows each point labelled as AI-drafted and unchecked, with its quote from this request, and says the requester does not see it', () => {
    renderWithProviders(<AppDomainBrief items={items} />);
    expect(screen.getByText('Brief')).toBeInTheDocument();
    expect(screen.getByText(/Drafted by AI from this request\. Nobody has checked it\. Only your team sees it; the person who made the request does not\./)).toBeInTheDocument();
    const card = screen.getByRole('group', { name: 'AI brief point: The vendor stores patient notes.' });
    expect(within(card).getByText('Drafted by AI, not checked')).toBeInTheDocument();
    expect(within(card).getByText('From this request:')).toBeInTheDocument();
    expect(within(card).getByText('stores the notes of each visit')).toBeInTheDocument();
    expect(screen.getAllByRole('group')).toHaveLength(2);
  });

  it('has no "Add to my sign-off note" when the note cannot be edited, and never an answer control', () => {
    renderWithProviders(<AppDomainBrief items={items} />);
    expect(screen.queryByRole('button', { name: /sign-off note/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Use|Edit/ })).toBeNull();
  });

  it('Add to my sign-off note hands over only the point text, says so politely, keeps focus on the button and does not repeat', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    renderWithProviders(<AppDomainBrief items={items} onAddToSignOffNote={onAdd} />);
    const button = screen.getByRole('button', { name: 'Add to my sign-off note: The vendor stores patient notes.' });
    await user.click(button);
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('The vendor stores patient notes.');
    const card = screen.getByRole('group', { name: 'AI brief point: The vendor stores patient notes.' });
    expect(within(card).getByRole('status')).toHaveTextContent('Added to your sign-off note.');
    expect(within(card).getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(button).toHaveFocus();
    await user.click(button);
    expect(onAdd).toHaveBeenCalledTimes(1);
    const other = screen.getByRole('group', { name: 'AI brief point: Access is for outside staff.' });
    expect(within(other).getByRole('status')).toHaveTextContent('');
  });

  it('Dismiss hides the point on this screen and moves focus to the Brief heading', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppDomainBrief items={items} />);
    await user.click(screen.getByRole('button', { name: 'Dismiss brief point: The vendor stores patient notes.' }));
    expect(screen.queryByText('The vendor stores patient notes.')).toBeNull();
    expect(screen.getByText('Access is for outside staff.')).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByText('Brief')).toHaveFocus());
  });

  it('says so when every point was dismissed', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppDomainBrief items={[items[0]!]} />);
    await user.click(screen.getByRole('button', { name: /Dismiss brief point/ }));
    expect(screen.getByText('You dismissed every point in the brief.')).toBeInTheDocument();
  });

  it('says so when the brief is empty', () => {
    renderWithProviders(<AppDomainBrief items={[]} />);
    expect(screen.getByText('The AI had no points for the brief on this request.')).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('has no axe violations', async () => {
    const { container } = renderWithProviders(<AppDomainBrief items={items} onAddToSignOffNote={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AppPastComparisons', () => {
  const refs = [ref('p1', 'INN-2026-0003', 'Badge printers', { outcome: 'Approved' })];
  const items = [
    { id: 'c1', requestId: 'p1', point: 'Also stored visit notes with a vendor.', quoteHere: 'stores the notes of each visit', quoteThere: 'keeps visit notes on its servers' },
    { id: 'c2', requestId: 'p9', point: 'A request you may not open.', quoteThere: 'secret words' },
  ];
  const open = () => userEvent.setup().click(screen.getByText(/Compared with past requests/));

  it('names the past request, shows both quotes and an Open link, and hides a note whose request is not in the visible list', async () => {
    renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} />);
    expect(screen.getByText('Compared with past requests (1)')).toBeInTheDocument();
    await open();
    expect(screen.getByText('INN-2026-0003 · Badge printers (Decided: Approved)')).toBeInTheDocument();
    expect(screen.getByText('Also stored visit notes with a vendor.')).toBeInTheDocument();
    expect(screen.getByText('This request:')).toBeInTheDocument();
    expect(screen.getByText('stores the notes of each visit')).toBeInTheDocument();
    expect(screen.getByText('That request:')).toBeInTheDocument();
    expect(screen.getByText('keeps visit notes on its servers')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open INN-2026-0003 Badge printers (opens in a new tab)' })).toHaveAttribute('href', '/submissions/p1/domains/security');
    expect(document.body.textContent).not.toMatch(/secret words|may not open/);
    expect(screen.getByText(/Drafted by AI\. Nobody has checked it\./)).toBeInTheDocument();
  });

  it('leaves out "This request:" when there is no quote from this request', async () => {
    renderWithProviders(<AppPastComparisons items={[{ id: 'c3', requestId: 'p1', point: 'Similar scope.', quoteThere: 'same scope' }]} refs={refs} openTo={openTo} />);
    await open();
    expect(screen.queryByText('This request:')).toBeNull();
    expect(screen.getByText('That request:')).toBeInTheDocument();
  });

  it('shows nothing at all when no note has a request in the list', () => {
    const { container } = renderWithProviders(<AppPastComparisons items={[items[1]!]} refs={refs} openTo={openTo} />);
    expect(container.textContent).toBe('');
    const again = renderWithProviders(<AppPastComparisons items={items} refs={[]} openTo={openTo} />);
    expect(again.container.textContent).toBe('');
  });

  it('Add to my sign-off note hands over a line naming the past request and the point, with a polite status', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} onAddToSignOffNote={onAdd} />);
    await open();
    const button = screen.getByRole('button', { name: 'Add to my sign-off note: comparison with INN-2026-0003 Badge printers' });
    await user.click(button);
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('Compared with INN-2026-0003 · Badge printers: Also stored visit notes with a vendor.');
    expect(screen.getByRole('status')).toHaveTextContent('Added to your sign-off note.');
    expect(button).toHaveFocus();
  });

  it('has no axe violations, open', async () => {
    const { container } = renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} onAddToSignOffNote={() => undefined} />);
    await open();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
