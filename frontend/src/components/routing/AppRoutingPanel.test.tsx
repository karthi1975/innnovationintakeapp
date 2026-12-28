import type { RoutingDomainRow, RoutingPreview } from '@intake/shared/api/workspace';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppRoutingPanel } from './AppRoutingPanel.tsx';

const row: RoutingDomainRow = { domain: 'security', label: 'Security', mode: 'computed', pass: 1, computed: 'routed', computedReason: 'x', routed: true, reason: '"Is it hosted?" was answered Yes', missingFacts: [], factLabels: [] };
const base: RoutingPreview = {
  version: 1,
  stage: 'domainReview',
  rows: [row],
  routedDomains: ['security'],
  pending: [],
  determined: true,
  facts: {},
  confirmation: { state: 'notConfirmed', reasons: ['Routing has not been confirmed yet.'] },
  carriedFacts: [],
  canChange: true,
};
const props = { requestName: 'ITR-1', flaggedDomains: new Set<string>(), onDecide: async () => {}, onAdd: async () => {}, onClear: async () => {}, onConfirm: async () => {}, describeError: String };

describe('AppRoutingPanel: a decision kept without a name', () => {
  const override = { routed: true, reason: 'r', at: '2026-01-01T00:00:00.000Z' } as unknown as RoutingDomainRow['override'];
  const rows = [{ ...row, override }, { ...row, domain: 'data', label: 'Data', routed: false, override }] as RoutingDomainRow[];
  it('says who decides on this request type, on both lists', () => {
    renderWithProviders(<AppRoutingPanel routing={{ ...base, rows }} {...props} decider="the intake coordinator" />);
    expect(screen.getAllByText('Overridden by the intake coordinator.')).toHaveLength(2);
    cleanup();
    renderWithProviders(<AppRoutingPanel routing={{ ...base, rows }} {...props} />);
    expect(screen.getAllByText('Overridden by the analyst.')).toHaveLength(2);
  });
});

describe('AppRoutingPanel confirmation (QA C-1)', () => {
  it('asks to confirm routing when the definition needs a confirmation (as before)', () => {
    renderWithProviders(<AppRoutingPanel routing={base} {...props} />);
    expect(screen.getByText('Routing is not confirmed yet.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm routing' })).toBeInTheDocument();
  });

  it('says the requester\'s answers routed the request, and shows no confirm control, when the definition needs none', () => {
    renderWithProviders(<AppRoutingPanel routing={{ ...base, confirmationNeeded: false, confirmation: { state: 'confirmed', reasons: [] } }} {...props} />);
    expect(screen.getByText(/The requester's answers routed this request/)).toBeInTheDocument();
    expect(screen.queryByText(/not confirmed/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm routing/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Routing is confirmed/)).not.toBeInTheDocument();
  });
});

describe('AppRoutingPanel: an IT domain the AI added (ARCH ai-routing-adds §8)', () => {
  const ai = {
    jobId: 'j1',
    criterionId: 'legal.agreement',
    criterionShort: 'A new agreement is needed outside an existing service.',
    evidence: [
      { quote: 'the vendor will host it and wants us to accept their terms', sourceQuestionId: 'strat.problem', sourceLabel: 'What problem does this solve?' },
      { quote: 'we will sign a yearly contract', sourceQuestionId: 'fit.value', sourceLabel: 'What value does it bring?' },
    ],
    inference: 'The vendor terms need a legal read.',
    confidence: 'strong' as const,
  };
  const legal: RoutingDomainRow = {
    domain: 'legal', label: 'Legal', mode: 'computed', pass: 1, computed: 'notRouted', computedReason: 'Not routed to Legal.', routed: true, reason: 'Added automatically by AI.', missingFacts: [], factLabels: [],
    override: { routed: true, reason: 'Added automatically by AI.', by: 'AI assistant', source: 'ai', ai },
  };
  const withAi: RoutingPreview = { ...base, rows: [row, legal], routedDomains: ['security', 'legal'] };
  const check = { state: 'added' as const, at: '2026-12-16T10:00:00.000Z', added: [{ domain: 'legal', label: 'Legal' }] };

  it('marks the row in words, shows the three-part reason on the page, and does not repeat the fixed reason or "Overridden by AI assistant"', () => {
    renderWithProviders(<AppRoutingPanel routing={withAi} {...props} aiCheck={check} />);
    const item = screen.getByText('Legal').closest('li')!;
    expect(within(item).getByText('Added by AI')).toBeInTheDocument();
    expect(within(item).getByText('Routed')).toBeInTheDocument();
    expect(within(item).getByText('“the vendor will host it and wants us to accept their terms” → A new agreement is needed outside an existing service.')).toBeInTheDocument();
    expect(within(item).getByText('Written by AI, not checked')).toBeInTheDocument();
    expect(within(item).queryByText('Added automatically by AI.')).toBeNull();
    expect(within(item).queryByText(/Overridden by/)).toBeNull();
    // A domain the rules routed has none of this.
    const sec = screen.getByText('Security').closest('li')!;
    expect(within(sec).queryByText('Added by AI')).toBeNull();
  });

  it('in triage the coordinator may remove it (one control, no second "remove the override"); while the domains review there is no remove and it says how to', () => {
    renderWithProviders(<AppRoutingPanel routing={withAi} {...props} aiCheck={check} />);
    const item = screen.getByText('Legal').closest('li')!;
    expect(within(item).getByRole('button', { name: 'Remove Legal…' })).toBeInTheDocument();
    expect(within(item).queryByRole('button', { name: /Remove the override/ })).toBeNull();
    expect(within(item).queryByText(/flags it as misrouted/)).toBeNull();
    cleanup();
    renderWithProviders(<AppRoutingPanel routing={{ ...withAi, canChange: false, canAdd: true }} {...props} aiCheck={check} />);
    const reviewing = screen.getByText('Legal').closest('li')!;
    expect(within(reviewing).queryByRole('button')).toBeNull();
    expect(within(reviewing).getByText('To take it off, the domain flags it as misrouted.')).toBeInTheDocument();
  });

  it('keyboard order inside the row: the "Why" disclosure, then Remove', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutingPanel routing={withAi} {...props} aiCheck={check} />);
    const item = screen.getByText('Legal').closest('li')!;
    const stops: string[] = [];
    for (let i = 0; i < 12 && stops.length < 2; i += 1) {
      await user.tab();
      if (item.contains(document.activeElement)) stops.push(document.activeElement?.textContent ?? '');
    }
    expect(stops).toEqual(['Why', 'Remove Legal…']);
  });

  it('shows one status line at the top, from the newest check; nothing when no check ran or it was skipped', () => {
    renderWithProviders(<AppRoutingPanel routing={withAi} {...props} aiCheck={check} />);
    expect(screen.getByText('AI added Legal after reading the request.')).toBeInTheDocument();
    cleanup();
    renderWithProviders(<AppRoutingPanel routing={base} {...props} aiCheck={{ state: 'none', at: check.at, added: [] }} />);
    expect(screen.getByText('AI read the request and added no IT domain.')).toBeInTheDocument();
    cleanup();
    renderWithProviders(<AppRoutingPanel routing={base} {...props} aiCheck={{ state: 'failed', at: check.at, added: [] }} />);
    expect(screen.getByText('AI could not check this request. It is routed by the answers alone.')).toBeInTheDocument();
    cleanup();
    renderWithProviders(<AppRoutingPanel routing={base} {...props} aiCheck={{ state: 'skipped', at: check.at, added: [] }} />);
    expect(screen.queryByText(/^AI /)).toBeNull();
    cleanup();
    renderWithProviders(<AppRoutingPanel routing={base} {...props} />);
    expect(screen.queryByText(/^AI /)).toBeNull();
    expect(screen.queryByText('Added by AI')).toBeNull();
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<AppRoutingPanel routing={withAi} {...props} aiCheck={check} />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
