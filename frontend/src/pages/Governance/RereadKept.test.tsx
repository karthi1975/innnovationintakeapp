/** A failed re-read of the governance page keeps the page and the choice made; access refused or a missing request removes it. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { failGets, reread } from '../../test/rereads.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeReviewApi;
let undo: (() => void) | undefined;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  fake.me = { ...fake.me, oid: 'bea-oid', name: 'Bea Lin', roles: ['ba'], domains: [] };
  fake.stage = 'governance';
  fake.answers['gov.body'] = 'eac';
  for (const d of ['security', 'legal']) Object.assign(fake.of(d), { status: 'signedOff', reviewer: 'Someone Else' });
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  undo?.();
  undo = undefined;
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});
const open = async () => {
  const { client } = renderApp('/submissions/r1/governance');
  return { client, radio: await screen.findByRole('radio', { name: 'Deferred' }) };
};

describe('the governance page when a re-read fails', () => {
  it.each([
    ['the request', /\/submissions\/r1$/],
    ['the sign-offs', /\/domains\/[a-z]+/],
  ])('keeps the page and the choice made when %s cannot be read again, and Try again works', async (_what, path) => {
    const user = userEvent.setup();
    const { client, radio } = await open();
    await user.click(radio);
    undo = failGets(path);
    await reread(client);
    expect(await screen.findByText(/could not refresh this page/i)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Deferred' })).toBe(radio);
    expect(radio).toBeChecked();
    undo();
    undo = undefined;
    await user.click(within(screen.getByText(/could not refresh this page/i).closest('[role=alert]') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/could not refresh this page/i)).toBeNull());
    expect(screen.getByRole('radio', { name: 'Deferred' })).toBe(radio);
    expect(radio).toBeChecked();
  });

  it.each([403, 404] as const)('removes the page when the re-read says %s', async (status) => {
    const { client } = await open();
    undo = failGets(/\/submissions\/r1$/, status);
    await reread(client);
    await waitFor(() => expect(screen.queryByRole('radio', { name: 'Deferred' })).toBeNull());
  });
});
