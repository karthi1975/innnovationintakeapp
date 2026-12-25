/** What the page keeps from before: only confirmed scores and the confirmed summary, and the two-step insights, while governance is open. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { FakeAiStaffApi, insightsDraft } from '../../test/fakeAiStaffApi.ts';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();

describe('governance shows only confirmed scores and the confirmed summary', () => {
  it("lists each domain's confirmed score with who confirmed it, and shows no draft", async () => {
    const ai = new FakeAiStaffApi();
    ai.install();
    ai.score.confirmed = {
      score: 4,
      rationale: 'Agreed.',
      rubricId: 'sample-rubric',
      sampleLabel: 'SAMPLE RUBRIC — not for decisions',
      confirmedBy: 'Rae Security',
      confirmedAt: '2026-12-05T09:00:00.000Z',
      edited: false,
    };
    ai.summary.confirmed = {
      text: 'The confirmed summary.',
      confirmedBy: 'Bea Lin',
      confirmedAt: '2026-12-05T09:00:00.000Z',
      edited: false,
    };
    ai.summary.draft = {
      suggestionId: 's',
      jobId: 'j',
      text: 'A draft nobody confirmed.',
      quotes: [],
      status: 'pending',
    };
    try {
      inGovernance();
      await openGovernance();
      const scores = await screen.findByRole('region', {
        name: 'Scores from each IT domain',
      });
      expect(await within(scores).findAllByText('4 of 5')).not.toHaveLength(0);
      expect(within(scores).getAllByText(/Confirmed by Rae Security/).length).toBeGreaterThan(0);
      expect(within(scores).getAllByText('SAMPLE RUBRIC — not for decisions').length).toBeGreaterThan(0);
      expect(await screen.findByText('The confirmed summary.')).toBeInTheDocument();
      expect(screen.queryByText('A draft nobody confirmed.')).toBeNull();
      expect(ai.writes()).toHaveLength(0);
    } finally {
      ai.uninstall();
    }
  });

  it('after the decision keeps the confirmed summary and offers no new draft', async () => {
    const ai = new FakeAiStaffApi();
    ai.summary.confirmed = {
      text: 'The confirmed summary.',
      confirmedBy: 'Bea Lin',
      confirmedAt: '2026-12-05T09:00:00.000Z',
      edited: false,
    };
    ai.install();
    try {
      inGovernance();
      kit.fake.stage = 'decided';
      await openGovernance();
      expect(await screen.findByText('The confirmed summary.')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', {
          name: /^Draft (insights|again) with AI$/,
        }),
      ).toBeNull();
    } finally {
      ai.uninstall();
    }
  });
});

describe('governance drafts and confirms the combined insights in two actions', () => {
  it('Draft insights with AI, then Confirm: the lead confirms before anyone else sees it', async () => {
    const ai = new FakeAiStaffApi();
    ai.nextSummaryDraft = insightsDraft();
    ai.install();
    try {
      const user = userEvent.setup();
      inGovernance();
      await openGovernance();
      await user.click(await screen.findByRole('button', { name: 'Draft insights with AI' }));
      await screen.findByText('Draft, not confirmed');
      expect(screen.getByText('Where the domains differ')).toBeInTheDocument();
      // Record decision is the one main button here: the insights' buttons are not red.
      expect(screen.getByRole('button', { name: 'Confirm the insights' })).toHaveAttribute('data-variant', 'secondary');
      expect(screen.getByRole('button', { name: RECORD })).toHaveAttribute('data-variant', 'primary');
      await user.click(screen.getByRole('button', { name: 'Confirm the insights' }));
      expect(await screen.findByText(/Confirmed by Bea Lin/)).toBeInTheDocument();
      expect(ai.writes().map((w) => w.path)).toEqual(['/submissions/r1/ai-jobs', '/submissions/r1/committee-summary/decision']);
    } finally {
      ai.uninstall();
    }
  });
});
