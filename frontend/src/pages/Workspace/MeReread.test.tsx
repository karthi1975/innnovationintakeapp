// One failed re-read of who the person is (a cut connection, a 503) does not take the page away while an earlier good answer is there: what is
// typed stays. A 401 or 403 still closes the page (a person who lost access must not keep it).
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { failGets } from '../../test/rereads.ts';

const undos: Array<() => void> = [];
afterEach(() => {
  while (undos.length > 0) undos.pop()?.();
  usePersonaStore.setState({ personaId: null });
});

/** GET /me fails (network cut, or this status) from now on. */
const failMe = (status?: 401 | 403 | 503): void => void undos.push(failGets(/\/me$/, status));

const LOST = /We could not tell whether it was/;

describe('the coordinator page', () => {
  let fake: FakeWorkspaceApi;
  beforeEach(() => {
    fake = new FakeWorkspaceApi();
    fake.install();
    undos.push(() => fake.uninstall());
    usePersonaStore.setState({ personaId: 'bea-lin' });
  });
  const start = async (user: ReturnType<typeof userEvent.setup>) => {
    const rows = fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
    fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    await user.type(await screen.findByRole('textbox', { name: /What value does it bring/ }), 'Saves nurse time.');
    await waitFor(() => expect(fake.patches().length).toBeGreaterThan(0));
    undos.push(loseNextWrite(false));
    await user.click(await screen.findByRole('button', { name: /Send to domain review/ }));
    await screen.findByText(LOST);
  };

  it.each([
    ['the connection is cut', undefined],
    ['the server answers 503', 503],
  ] as const)('%s during Reload: the page and the typed text stay', async (_name, status) => {
    const user = userEvent.setup();
    await start(user);
    failMe(status);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await new Promise((r) => setTimeout(r, 600));
    expect(screen.queryByText('We could not check who you are.')).toBeNull();
    expect(screen.getByRole('textbox', { name: /What value does it bring/ })).toHaveValue('Saves nurse time.');
  });

  it.each([401, 403] as const)('a %s on that re-read still closes the page', async (status) => {
    const user = userEvent.setup();
    await start(user);
    failMe(status);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /What value does it bring/ })).toBeNull());
  });
});

describe('the review page of a domain', () => {
  let fake: FakeReviewApi;
  beforeEach(() => {
    fake = new FakeReviewApi();
    fake.install();
    undos.push(() => fake.uninstall());
    usePersonaStore.setState({ personaId: 'reviewer-security' });
  });
  const start = async (user: ReturnType<typeof userEvent.setup>) => {
    renderApp('/submissions/r1/domains/security');
    await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
    await user.type(await screen.findByRole('textbox', { name: /Comment/ }), 'Looks fine to us.');
    undos.push(loseNextWrite(false));
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    await screen.findByText(LOST);
  };

  it('a failed re-read of who the person is: the page and the typed comment stay', async () => {
    const user = userEvent.setup();
    await start(user);
    failMe(503);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await new Promise((r) => setTimeout(r, 600));
    expect(screen.queryByText('We could not check who you are.')).toBeNull();
    expect(screen.getByRole('textbox', { name: /Comment/ })).toHaveValue('Looks fine to us.');
  });

  it.each([401, 403] as const)('a %s still closes the page', async (status) => {
    const user = userEvent.setup();
    await start(user);
    failMe(status);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /Comment/ })).toBeNull());
  });
});
