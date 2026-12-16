import type { RoutingDomainRow, RoutingPreview } from '@intake/shared/api/workspace';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
