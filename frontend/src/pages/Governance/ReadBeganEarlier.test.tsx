// A read that BEGAN before a write was lost proves nothing about that write: it does not end the doubt, and a Reload after the loss reads again
// at once (it does not wait for, or share, the older read).
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';
import { currentWriteGate } from '../../services/writeGate.ts';

setupGovernanceFake();
const undos: Array<() => void> = [];
afterEach(() => {
  while (undos.length > 0) undos.pop()?.();
});

/** From now on a read of the request is taken at once (what the server holds now) but handed over only when `release` is called. */
function slowReads(): { release: () => void } {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
    if ((c.method ?? 'get').toLowerCase() === 'get' && /\/submissions\/r1$/.test(c.url ?? '')) {
      const snapshot = await inner(c as never);
      await gate;
      return snapshot;
    }
    return inner(c as never);
  }) as never;
  undos.push(() => {
    api.defaults.adapter = inner as never;
  });
  return { release };
}

const withdraw = () => {
  Object.assign(kit.fake.of('security'), { status: 'awaiting', reviewer: undefined, signedOffAt: undefined });
  // a sign-off touches only the domain's review: the request's version does not move
};
const signAgain = () => {
  Object.assign(kit.fake.of('security'), { status: 'signedOff', reviewer: 'Someone Else', signedOffAt: '2026-12-03T09:00:00.000Z' });
  // a sign-off touches only the domain's review: the request's version does not move
};

describe('governance: a read under way when a write of the page is lost', () => {
  it('the old read arrives: the doubt stays, Record stays blocked, and a Reload then reads again at once and settles it', async () => {
    const user = userEvent.setup();
    inGovernance();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    withdraw();
    await user.click(screen.getByRole('button', { name: RECORD }));
    expect((await screen.findAllByText('Governance is blocked.')).length).toBeGreaterThan(0);
    signAgain();
    const before = kit.fake.writes().length;
    const slow = slowReads();
    await user.click(screen.getAllByRole('button', { name: 'Reload' })[0]!);
    // While that read is slow, a write of the page is lost (the answer never comes).
    act(() => currentWriteGate()?.lost());
    await act(async () => {
      slow.release();
      await new Promise((r) => setTimeout(r, 400));
    });
    await user.click(screen.getByRole('button', { name: RECORD }));
    expect(kit.fake.writes(), 'still in doubt: nothing is sent').toHaveLength(before);
    // Reload now reads again, at once (not "reading" for ever, not the older read), and settles it.
    await user.click(screen.getAllByRole('button', { name: 'Reload' })[0]!);
    await waitFor(() => expect(screen.getByRole('button', { name: RECORD })).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(screen.getByRole('button', { name: RECORD }));
    await waitFor(() => expect(kit.fake.stage).toBe('decided'));
  });
});
