// S13: "Not needed. Add one:" (ARCH-all-screens screen 2, ADR-S6). Several domains go with one reason.
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { has, rulesFor } from '../../test/cssOf.ts';
import { AppAddDomains, NO_STEP } from './index.ts';
import { click, Host, legal, privacy, row, said, security, typeReason } from './routes.fixture.tsx';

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
    expect(screen.getByText('Adds Legal and Privacy. Nobody is told until you send it. Then Sam Ortiz can read your reason.')).toBeInTheDocument();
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

  it('offers no way to add when no domain may be added (it still says why the others were not asked: QA F10b)', () => {
    renderWithProviders(<AppAddDomains rows={[security, legal]} canAdd={false} reviewing={false} step={NO_STEP} onStep={() => {}} describeError={said} onAdd={async () => {}} />);
    expect(screen.queryByRole('group', { name: 'Add an IT domain' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Legal' })).toBeNull();
    expect(screen.getByText('Why not the others?')).toBeInTheDocument();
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

describe('AppAddDomains: what the live page had and the first redesign lost (QA F10)', () => {
  const removed = row('legal', 'Legal', { routed: false, computed: 'routed', reason: 'Changed by hand.', override: { routed: false, reason: 'Not needed here.', by: 'Bea Lin', at: '2026-12-18T10:00:00Z' } });
  const show = (over: Record<string, unknown> = {}, rows = [security, removed, privacy]) => {
    const p = { onAdd: vi.fn(async () => {}), onClear: vi.fn(async () => {}), onDone: vi.fn(), ...over };
    renderWithProviders(<Host>{(step, set) => <AppAddDomains rows={rows} canAdd reviewing={false} requesterName="Sam Ortiz" step={step} onStep={set} describeError={said} {...p} />}</Host>);
    return p;
  };

  it('a) a domain a person removed looks different from the ones the rules did not need, and the removal can be taken back with a reason', async () => {
    const u = userEvent.setup();
    const p = show();
    expect(screen.getByText(/Removed by hand/)).toHaveTextContent('Legal');
    expect(screen.getByText(/Removed by hand/)).toHaveTextContent('Bea Lin');
    const group = screen.getByRole('group', { name: 'Add an IT domain' });
    expect(within(group).queryByRole('button', { name: 'Legal' })).toBeNull();
    expect(within(group).getByRole('button', { name: 'Privacy' })).toBeInTheDocument();
    await click(u, /^Take back/);
    expect(screen.getByText(/Legal goes back to what the rule says/)).toBeInTheDocument();
    await typeReason(u, 'It is needed after all.');
    await click(u, 'Back to the rule for Legal');
    expect(p.onClear).toHaveBeenCalledWith('legal', 'override', 'It is needed after all.');
  });

  it('b) why each domain was not asked is on the page, in every stage, also where nothing can be added', async () => {
    const u = userEvent.setup();
    cleanup();
    renderWithProviders(<Host>{(step, set) => <AppAddDomains rows={[security, legal, privacy]} canAdd={false} reviewing={false} requesterName="Sam Ortiz" step={step} onStep={set} describeError={said} onAdd={async () => {}} />}</Host>);
    await u.click(screen.getByText('Why not the others?'));
    expect(screen.getByText(/Legal: No agreement is needed\./)).toBeInTheDocument();
    expect(screen.getByText(/Privacy: No personal data\./)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Add an IT domain' })).toBeNull();
  });

  it('names who joins by the rule before the send, and says nothing about it when nothing joins (QA B2)', async () => {
    const u = userEvent.setup();
    renderWithProviders(<Host>{(step, set) => <AppAddDomains rows={[security, legal, privacy]} canAdd reviewing={false} requesterName="Sam Ortiz" step={step} onStep={set} describeError={said} onAdd={async () => {}} whatIf={(c) => ({ joins: (c.add?.length ?? 0) > 1 ? ['Project Management'] : [], leaves: [] })} />}</Host>);
    await click(u, 'Legal');
    expect(screen.getByText('Adds Legal. Nobody is told until you send it. Then Sam Ortiz can read your reason.')).toBeInTheDocument();
    await click(u, 'Privacy');
    expect(screen.getByText('Adds Legal and Privacy. Project Management joins too. Nobody is told until you send it. Then Sam Ortiz can read your reason.')).toBeInTheDocument();
  });

  it('taking a removal back names who else joins before it is sent (QA round 3)', async () => {
    const u = userEvent.setup();
    show({ whatIf: () => ({ joins: ['Project Management'], leaves: [] }) });
    await click(u, /^Take back/);
    expect(screen.getByText(/Legal goes back to what the rule says\. Project Management joins too\./)).toBeInTheDocument();
  });
});
