// One failed re-read of who the person is does not take the governance page away while an earlier good answer is there: the typed reason
// stays. A 401 or 403 still closes the page.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { inGovernance, kit, openGovernance, setupGovernanceFake } from '../../test/governanceKit.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { failGets } from '../../test/rereads.ts';

setupGovernanceFake();
const undos: Array<() => void> = [];
afterEach(() => {
  while (undos.length > 0) undos.pop()?.();
});
const LOST = /We could not confirm that it was reopened/;
const REASON = 'Why is it being reopened?';

async function start(user: ReturnType<typeof userEvent.setup>) {
  inGovernance();
  kit.fake.stage = 'decided';
  kit.fake.answers = { ...kit.fake.answers, 'gov.body': 'eac', 'gov.decision': 'deferred', 'gov.date': '2026-12-20' };
  kit.fake.me = { ...kit.fake.me, oid: 'ada-oid', name: 'Ada Park', roles: ['admin'] };
  await openGovernance();
  await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
  await user.type(await screen.findByRole('textbox', { name: REASON }), 'Look again.');
  undos.push(loseNextWrite(false));
  await user.click(screen.getByRole('button', { name: 'Reopen' }));
  await screen.findByText(LOST);
}

describe('the governance page', () => {
  it('a failed re-read of who the person is (503): the page and the typed reason stay', async () => {
    const user = userEvent.setup();
    await start(user);
    undos.push(failGets(/\/me$/, 503));
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await new Promise((r) => setTimeout(r, 600));
    expect(screen.queryByText('We could not check who you are.')).toBeNull();
    expect(screen.getByRole('textbox', { name: REASON })).toHaveValue('Look again.');
  });

  it.each([401, 403] as const)('a %s on that re-read still closes the page', async (status) => {
    const user = userEvent.setup();
    await start(user);
    undos.push(failGets(/\/me$/, status));
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: REASON })).toBeNull());
  });
});
