/** L1: the page is open while the request is still at an earlier stage; a colleague sends it to governance. The choices start fresh from what is shown, and that is what is seen. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';
import { reread } from '../../test/rereads.ts';

setupGovernanceFake();

describe('the request arrives in governance while the page is open', () => {
  it('the first Record decision goes through: no "changed"', async () => {
    const user = userEvent.setup();
    inGovernance();
    kit.fake.stage = 'assessment';
    const app = await openGovernance();
    kit.fake.stage = 'governance'; // a colleague sent it
    kit.fake.version += 1;
    await reread(app.client);
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(screen.getByRole('button', { name: RECORD }));
    await waitFor(() => expect(kit.fake.answers['gov.decision']).toBeDefined());
    expect(screen.queryByText(/This request changed/)).toBeNull();
  });
});
