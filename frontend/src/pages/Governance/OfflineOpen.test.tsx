/** F1 on the governance page: opened again from the cache offline, the choices made stay when the paused reads start (slow or failing); a colleague change made offline is refused once. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';
import { comeBackOffline, readsWork, type ReadKind } from '../../test/offlineOpen.ts';

setupGovernanceFake();
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const declined = () => screen.queryByRole('radio', { name: 'Declined' });

describe.each<ReadKind>(['review', 'request', 'both', 'fails'])('governance opened from the cache offline, then the connection returns (%s read)', (kind) => {
  it('keeps the choice while the read runs; a colleague change made offline is refused once, then the retry works', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await screen.findByRole('radio', { name: 'Declined' });
    const reconnect = await comeBackOffline(
      app,
      '/home',
      '/submissions/r1/governance',
      () => expect(declined()).toBeNull(),
      kind,
      () => void (kit.fake.version += 1),
    );
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await reconnect();
    await sleep(150);
    expect(declined()).toBeChecked();
    await sleep(500);
    expect(declined()).toBeChecked();
    if (kind === 'fails') {
      expect((await screen.findAllByText('We could not refresh this page.')).length).toBeGreaterThan(0);
      readsWork();
    }
    await user.click(screen.getByRole('button', { name: RECORD }));
    expect(await screen.findByText(/This request changed/)).toBeInTheDocument();
    expect(kit.fake.answers['gov.decision']).toBeUndefined();
    expect(declined()).toBeChecked();
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/This request changed/)).toBeNull());
    expect(declined()).toBeChecked();
    await sleep(600); // the slow read made by Reload is drawn
    await user.click(screen.getByRole('button', { name: RECORD }));
    await waitFor(() => expect(kit.fake.answers['gov.decision']).toBeDefined());
  });
});
