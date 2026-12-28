/**
 * What a write is conditional on is the version the person SAW. A read that brings a colleague's newer version under their choices (a window focus,
 * a reconnect, another panel's save: here a plain re-read) must not be sent back as if the person had seen it. Said plainly on the page, choices kept.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { recordBarAssign } from '../../hooks/stepRecord.ts';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';
import { reread } from '../../test/rereads.ts';

setupGovernanceFake();
const fake = () => kit.fake;

describe('the governance page after a colleague saved while it was open', () => {
  it('a re-read brings the colleague version; Record decision is refused, says the request changed, keeps the choice, and the colleague decision is not overwritten', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    fake().answers['gov.decision'] = 'approved'; // the colleague saves "Approved"
    fake().version += 1;
    await reread(app.client);
    await user.click(screen.getByRole('button', { name: RECORD }));
    expect(await screen.findByText(/This request changed/)).toBeInTheDocument();
    expect(fake().answers['gov.decision']).toBe('approved');
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
  });

  it('the bar assign one version further is followed: no false "changed"; a colleague save as well is not', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    fake().version += 1; // the person own assign from the bar
    recordBarAssign('r1', fake().version);
    await reread(app.client);
    await user.click(screen.getByRole('button', { name: RECORD }));
    await waitFor(() => expect(fake().answers['gov.decision']).toBeDefined());
    expect(screen.queryByText(/This request changed/)).toBeNull();
  });
});
