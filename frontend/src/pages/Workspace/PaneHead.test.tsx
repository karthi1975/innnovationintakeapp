import type { Question } from '@intake/shared/definitions/types';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { submissionService } from '../../services/submissionService.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { PaneHead } from './PaneHead.tsx';

const outcome = {
  id: 'gov.decision',
  sectionId: 's',
  label: 'Decision',
  type: 'singleChoice',
  options: [{ id: 'approved', label: 'Approved' }],
  decisionOutcome: true,
  groups: [],
} as unknown as Question;

describe('PaneHead: the done note is always first (QA round 3, point 8)', () => {
  it('stands above the decision and above who asked', async () => {
    vi.spyOn(submissionService, 'history').mockResolvedValue({
      audience: 'staff',
      total: 1,
      items: [{ id: 'e1', action: 'requestInfo', actor: 'Bea Lin', at: '2026-12-24T10:00:00Z', reason: 'Which vendor?' }],
    } as never);
    renderWithProviders(<PaneHead noteText="Asked Jamie Doe." noteKey="x" questions={[outcome]} answers={{ 'gov.decision': 'approved' }} askedHere id="r1" />);
    await screen.findByText('Which vendor?');
    const note = screen.getByText('Asked Jamie Doe.');
    const decision = screen.getByText(/^Decision: Approved/);
    const asked = screen.getByText(/asked$/);
    expect(note.compareDocumentPosition(decision) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.compareDocumentPosition(asked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
