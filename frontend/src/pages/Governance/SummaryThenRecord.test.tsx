/** M3c: confirming the insights raises the REQUEST by one (backend review/summary.ts:107), and that step is the person's own: Record decision is not refused for it. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { FakeAiStaffApi, insightsDraft } from '../../test/fakeAiStaffApi.ts';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';
import { reread } from '../../test/rereads.ts';

setupGovernanceFake();
let ai: FakeAiStaffApi;
beforeEach(() => {
  resetSteps();
  ai = new FakeAiStaffApi();
  ai.nextSummaryDraft = insightsDraft();
  ai.summary.version = 5; // the request's version, as the request fake has it
  ai.onRequestMoved = () => void (kit.fake.version += 1);
  ai.install();
});
afterEach(() => ai.uninstall());

const confirmInsights = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Draft insights with AI' }));
  await screen.findByText('Draft, not confirmed');
  await user.click(screen.getByRole('button', { name: 'Confirm the insights' }));
  await screen.findByText(/Confirmed by Bea Lin/);
};

describe('confirm the insights, then Record decision', () => {
  it('goes through at once: no "changed"', async () => {
    const user = userEvent.setup();
    inGovernance();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await confirmInsights(user);
    await user.click(screen.getByRole('button', { name: RECORD }));
    await waitFor(() => expect(kit.fake.answers['gov.decision']).toBeDefined());
    expect(screen.queryByText(/This request changed/)).toBeNull();
  });

  it('a colleague change as well (after the confirm) is refused once; Reload (the page says so) makes what is shown the version seen, the choice is kept, and the retry goes through; a second change is refused again', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await confirmInsights(user);
    kit.fake.version += 1; // a colleague
    await reread(app.client);
    await user.click(screen.getByRole('button', { name: RECORD }));
    expect(await screen.findByText(/This request changed/)).toBeInTheDocument();
    expect(kit.fake.answers['gov.decision']).toBeUndefined();
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/This request changed/)).toBeNull());
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
    kit.fake.version += 1; // a second colleague change the page has not read
    await user.click(screen.getByRole('button', { name: RECORD }));
    await screen.findAllByText(/This request changed/);
    expect(kit.fake.answers['gov.decision']).toBeUndefined();
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/This request changed/)).toBeNull());
    await user.click(screen.getByRole('button', { name: RECORD }));
    await waitFor(() => expect(kit.fake.answers['gov.decision']).toBeDefined());
  });
});
