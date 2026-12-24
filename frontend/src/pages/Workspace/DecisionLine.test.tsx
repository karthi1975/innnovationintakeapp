import { screen } from '@testing-library/react';
import type { Question } from '@intake/shared/definitions/types';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { DecisionLine } from './DecisionLine.tsx';

const outcome = { id: 'gov.decision', sectionId: 's', label: 'Decision', type: 'singleChoice', options: [{ id: 'approved', label: 'Approved' }, { id: 'declined', label: 'Declined' }], decisionOutcome: true, groups: [] } as unknown as Question;
const body = { id: 'gov.body', sectionId: 's', label: 'Deciding body', type: 'singleChoice', options: [{ id: 'eac', label: 'EAC' }], groups: [] } as unknown as Question;

describe('DecisionLine: the governance decision stands in one line on the page (HCI table)', () => {
  it('says the outcome, and the body when there is one', () => {
    renderWithProviders(<DecisionLine questions={[outcome, body]} answers={{ 'gov.decision': 'approved', 'gov.body': 'eac' }} />);
    expect(screen.getByText('Decision: Approved, by EAC.')).toBeInTheDocument();
  });

  it('draws nothing while nothing is decided', () => {
    const { container } = renderWithProviders(<DecisionLine questions={[outcome, body]} answers={{ 'gov.body': 'eac' }} />);
    expect(container.textContent).toBe('');
  });
});
