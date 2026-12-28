// The way back reached by keyboard while the request still reads: it keeps focus when the request arrives, and Enter goes to the queue.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

it('"‹ Work queue" has focus before and after the request arrives; Enter then opens the queue', async () => {
  const user = userEvent.setup();
  fake.add({ id: 'r1', title: 'Scribe pilot' });
  const { router } = renderApp('/');
  const row = await screen.findByRole('link', { name: /Scribe pilot/ });
  let release!: () => void;
  fake.hold = new Promise<void>((r) => (release = r));
  await user.click(row);
  await screen.findByText('Loading the request…');
  const back = () => screen.getByRole('link', { name: /‹ Work queue/ });
  back().focus();
  release();
  await waitFor(() => expect(screen.queryByText('Loading the request…')).toBeNull());
  expect(back()).toHaveFocus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(router.state.location.pathname).toBe('/'));
});
