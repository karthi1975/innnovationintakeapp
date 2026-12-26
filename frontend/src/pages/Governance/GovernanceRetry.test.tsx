/** M4 (QA-full-review-2026-12-23): trying again after a failed decision never conflicts with the person's own first attempt, even when the first attempt WAS taken but its answer was lost. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });
let restore: (() => void) | undefined;
beforeEach(() => inGovernance());
afterEach(() => {
  restore?.();
  restore = undefined;
});

/** The nth write (1 = the save, 2 = the step) is taken by the server and its answer never arrives. */
function loseWrite(n: number): void {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let seen = 0;
  api.defaults.adapter = (async (c: { method?: string }) => {
    if ((c.method ?? 'get').toLowerCase() !== 'get' && ++seen === n) {
      await inner(c as never);
      throw new AxiosError('Network Error', 'ERR_NETWORK', c as never, {});
    }
    return inner(c as never);
  }) as never;
  restore = () => {
    api.defaults.adapter = inner as never;
  };
}

describe('retrying a decision that did not seem to go through', () => {
  it('the save was taken but its answer lost: after Reload the second press goes through, with no "changed" message', async () => {
    const user = userEvent.setup();
    restore = loseNextWrite(true);
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    await screen.findByRole('button', { name: 'Reload' });
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull());
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
    expect(screen.queryByText(/This request changed/)).toBeNull();
  });

  it('the step was taken but its answer lost: Reload shows it recorded, and nothing is sent again', async () => {
    const user = userEvent.setup();
    loseWrite(2);
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull());
    expect(fake().stage).toBe('decided');
    expect(screen.queryByText(/This request changed|Someone else changed/)).toBeNull();
    expect(fake().writes()).toHaveLength(2);
  });
});
