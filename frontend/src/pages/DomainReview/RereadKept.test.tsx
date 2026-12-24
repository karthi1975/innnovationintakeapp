/** A failed re-read of the reviewer's page keeps the page and the typed note; access refused or a missing request removes it. */
import { act, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { failGets, reread } from '../../test/rereads.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });
let fake: FakeReviewApi;
let undo: (() => void) | undefined;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  undo?.();
  undo = undefined;
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});
const note = () => screen.findByRole('textbox', { name: /Comment \(optional\)/ });

describe('the review page when a re-read fails', () => {
  it.each([
    ['the request', /\/submissions\/r1$/],
    ['the review', /\/domains\/security/],
  ])('keeps the page, the same box and the typed note when %s cannot be read again, and Try again works', async (_what, path) => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    const box = await note();
    await user.type(box, 'My sign-off note');
    undo = failGets(path);
    await reread(client);
    expect(await screen.findByText(/could not refresh this page/i)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Comment \(optional\)/ })).toBe(box);
    expect(box).toHaveValue('My sign-off note');
    undo();
    undo = undefined;
    await user.click(within(screen.getByText(/could not refresh this page/i).closest('[role=alert]') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/could not refresh this page/i)).toBeNull());
    expect(screen.getByRole('textbox', { name: /Comment \(optional\)/ })).toBe(box);
    expect(box).toHaveValue('My sign-off note');
  });

  it.each([403, 404] as const)('removes the page when the re-read says %s', async (status) => {
    const { client } = renderApp('/submissions/r1/domains/security');
    await note();
    undo = failGets(/\/submissions\/r1$/, status);
    await reread(client);
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Comment \(optional\)/ })).toBeNull());
  });
});

describe('the review page when moving to another review (R3)', () => {
  it('does not carry the sign-off note to the review of another IT domain', async () => {
    const user = userEvent.setup();
    fake.me = { ...fake.me, domains: ['security', 'legal'] };
    const app = renderApp('/submissions/r1/domains/security');
    await user.type(await note(), 'Note for security');
    await act(async () => void app.router.navigate('/submissions/r1/domains/legal'));
    // The note would be lost, so the page asks first; the person leaves.
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Comment \(optional\)/ })).toHaveValue(''));
  });
});

