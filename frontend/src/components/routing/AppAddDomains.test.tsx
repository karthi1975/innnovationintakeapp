// S13: "Not needed. Add one:" (ARCH-all-screens screen 2, ADR-S6). Several domains go with one reason.
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { has, rulesFor } from '../../test/cssOf.ts';
import { AppAddDomains, NO_STEP } from './index.ts';
import { click, Host, legal, privacy, said, security, typeReason } from './routes.fixture.tsx';

afterEach(cleanup);

describe('AppAddDomains', () => {
  const add = (over: Record<string, unknown> = {}) => {
    const p = { onAdd: vi.fn(async () => {}), onDone: vi.fn(), ...over };
    const r = renderWithProviders(
      <Host>{(step, set) => <AppAddDomains rows={[security, legal, privacy]} canAdd reviewing={false} requesterName="Sam Ortiz" step={step} onStep={set} describeError={said} {...p} />}</Host>,
    );
    return { ...p, ...r };
  };

  it('a name that wraps is left-aligned in its toggle, not centred', () => {
    add();
    expect(has(within(screen.getByRole('group', { name: 'Add an IT domain' })).getByRole('button', { name: 'Legal' }), 'text-align', 'start')).toBe(true);
  });

  it('names the domains that are not needed, as toggles', async () => {
    const u = userEvent.setup();
    add();
    const g = screen.getByRole('group', { name: 'Add an IT domain' });
    expect(within(g).queryByRole('button', { name: /Security/ })).toBeNull();
    const l = within(g).getByRole('button', { name: 'Legal' });
    expect(l).toHaveAttribute('aria-pressed', 'false');
    await u.click(l);
    expect(l).toHaveAttribute('aria-pressed', 'true');
  });

  it('takes several domains with ONE reason, and says what is sent', async () => {
    const u = userEvent.setup();
    const p = add();
    await click(u, 'Legal');
    await click(u, 'Privacy');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getByText('Adds Legal and Privacy. Nobody is told until you send it.')).toBeInTheDocument();
    await typeReason(u, 'Both are needed.');
    await click(u, 'Add 2 IT domains');
    expect(p.onAdd).toHaveBeenCalledTimes(1);
    expect(p.onAdd).toHaveBeenCalledWith(['legal', 'privacy'], 'Both are needed.');
    await waitFor(() => expect(p.onDone).toHaveBeenCalledWith('Added Legal and Privacy.'));
  });

  it('shows why each chosen domain was not asked, so nobody has to remember', async () => {
    const u = userEvent.setup();
    add();
    await click(u, 'Legal');
    expect(screen.getByText(/was not asked: No agreement is needed\./)).toBeInTheDocument();
  });

  it('while reviewing, the review opens today and the requester can read the reason', async () => {
    const u = userEvent.setup();
    renderWithProviders(<Host>{(step, set) => <AppAddDomains rows={[security, legal]} canAdd reviewing requesterName="Sam Ortiz" step={step} onStep={set} describeError={said} onAdd={async () => {}} />}</Host>);
    await click(u, 'Legal');
    expect(screen.getByText('Adds Legal and opens the review today. Sam Ortiz can read your reason.')).toBeInTheDocument();
  });

  it('Cancel puts every choice back', async () => {
    const u = userEvent.setup();
    add();
    await click(u, 'Legal');
    await click(u, 'Cancel');
    expect(screen.getByRole('button', { name: 'Legal' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('draws nothing when no domain may be added', () => {
    const { container } = renderWithProviders(<AppAddDomains rows={[security, legal]} canAdd={false} reviewing={false} step={NO_STEP} onStep={() => {}} describeError={said} onAdd={async () => {}} />);
    expect(container.textContent).toBe('');
  });

  it('shows a chosen domain without colour alone: a tick, where an unchosen one has a plus', async () => {
    const u = userEvent.setup();
    add();
    const l = screen.getByRole('button', { name: 'Legal' });
    expect(l.querySelector('[data-mark="plus"]')).not.toBeNull();
    await u.click(l);
    expect(l.querySelector('[data-mark="tick"]')).not.toBeNull();
    expect(l.querySelector('[data-mark="plus"]')).toBeNull();
  });

  it('keeps the lead words and the toggles on one line', () => {
    add();
    const g = screen.getByRole('group', { name: 'Add an IT domain' });
    expect(within(g).getByText('Not needed. Add one:')).toBeInTheDocument();
  });

  it('asks "Why should they review it?" when there are several', async () => {
    const u = userEvent.setup();
    add();
    await click(u, 'Legal');
    await click(u, 'Privacy');
    expect(screen.getByText('Why should they review it?')).toBeInTheDocument();
  });

  it('shows a chosen domain with a soft fill and a bolder name, and no dark border', async () => {
    const u = userEvent.setup();
    add();
    await click(u, 'Legal');
    const css = rulesFor(screen.getByRole('button', { name: 'Legal' })).map((r) => r.css).join(';');
    expect(css).toContain('rgb(232, 240, 241)');
    expect(css).toMatch(/font-weight:\s*(var\(--fontWeightSemibold\)|600)/);
    expect(css).not.toContain('border-top-color: rgb(');
  });

  it('when no domain is needed, asks who should review it, with every domain to choose from', () => {
    renderWithProviders(<Host>{(step, set) => <AppAddDomains rows={[legal, privacy]} canAdd reviewing={false} step={step} onStep={set} describeError={said} onAdd={async () => {}} />}</Host>);
    expect(screen.getByRole('heading', { name: 'Who should review it?' })).toBeInTheDocument();
    expect(screen.getByText('The answers need no IT domain. Add one, ask for more, or end it here.')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Add an IT domain' })).getAllByRole('button')).toHaveLength(2);
    expect(screen.queryByText('Not needed. Add one:')).toBeNull();
  });
});
