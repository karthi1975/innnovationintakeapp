/** A decision on an AI draft whose answer was lost may have been taken: the panel does not say "That was not done." or "Nothing was changed". */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderAi } from '../../test/renderAi.tsx';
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

describe('the committee summary, confirming', () => {
  it('after a lost answer says it could not tell, not that it was not done and nothing changed', async () => {
    const user = userEvent.setup();
    renderAi(<AppCommitteeSummary submissionId="r1" requestName="INN-2026-0007" />);
    await user.click(await screen.findByRole('button', { name: 'Draft the committee summary with AI' }));
    await screen.findByText('Draft, not confirmed');
    undo = loseNextWrite(true);
    await user.click(screen.getByRole('button', { name: 'Confirm the summary' }));
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    expect(screen.queryByText('That was not done.')).toBeNull();
    expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  });
});
