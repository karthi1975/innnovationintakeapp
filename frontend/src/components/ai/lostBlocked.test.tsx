/** A lost answer on one AI panel puts the page in doubt: the draft panels stay blocked (nothing is sent) until the page was read again. */
import { useQuery } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderAi } from '../../test/renderAi.tsx';
import { ReadAgainProvider } from '../reviewer/ReadAgainProvider.tsx';
import { AppDraftAnalysis } from './scoring/AppDraftAnalysis.tsx';
import { AppCommitteeSummary } from './summary/AppCommitteeSummary.tsx';

let fake: FakeAiStaffApi;
let undo: (() => void) | null = null;
beforeEach(() => {
  fake = new FakeAiStaffApi();
  fake.install();
});
afterEach(() => {
  undo?.();
  undo = null;
  fake.uninstall();
});

const KEYS = [['page']] as const;
function Page({ children }: { children: React.ReactNode }) {
  useQuery({ queryKey: ['page'], queryFn: async () => 1 });
  return <>{children}</>;
}
const LOST = 'We could not tell whether it was done.';

describe('the AI panels in a page that is in doubt', () => {
  it('a lost confirm of the score blocks Confirm, Edit and Reject (nothing is sent) until Reload, and the draft is still there', async () => {
    const user = userEvent.setup();
    renderAi(
      <ReadAgainProvider keys={KEYS}>
        <Page>
          <AppDraftAnalysis submissionId="r1" domain="security" requestName="INN-2026-0007" />
        </Page>
      </ReadAgainProvider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Draft a score for Security with AI' }));
    await screen.findByText('Draft, not confirmed');
    undo = loseNextWrite(false);
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    const writes = fake.writes().length;
    for (const name of ['Confirm the score for Security', 'Edit the score for Security', 'Reject the draft score for Security']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
    }
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    expect(fake.writes()).toHaveLength(writes);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(screen.getByRole('button', { name: 'Reject the draft score for Security' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('a lost confirm of the summary blocks Confirm again until Reload', async () => {
    const user = userEvent.setup();
    renderAi(
      <ReadAgainProvider keys={KEYS}>
        <Page>
          <AppCommitteeSummary submissionId="r1" requestName="INN-2026-0007" />
        </Page>
      </ReadAgainProvider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Draft the committee summary with AI' }));
    await screen.findByText('Draft, not confirmed');
    undo = loseNextWrite(false);
    await user.click(screen.getByRole('button', { name: 'Confirm the summary' }));
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    const writes = fake.writes().length;
    expect(screen.getByRole('button', { name: 'Confirm the summary' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Confirm the summary' }));
    expect(fake.writes()).toHaveLength(writes);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
  });
});
