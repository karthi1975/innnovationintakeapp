/**
 * F1 on the coordinator's page: opened again from the cache offline, the words typed in a step stay when the paused reads start (slow or failing); a
 * colleague's change made offline is refused once ("This request changed"), Reload reopens the step with the words, and the retry works.
 */
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { comeBackOffline, readsWork, type ReadKind } from '../../test/offlineOpen.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });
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
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const foot = () => screen.getByRole('group', { name: 'Next step' });
const words = () => within(foot()).getByRole('textbox', { name: /Your message to/ });

describe.each<ReadKind>(['review', 'request', 'both', 'fails'])('the coordinator page opened from the cache offline, then the connection returns (%s read)', (kind) => {
  it('keeps the typed words while the read runs; a colleague change made offline is refused once, Reload keeps the words, and the retry works', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'r1' });
    const app = renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    const reconnect = await comeBackOffline(
      app,
      '/home',
      '/submissions/r1/workspace',
      () => expect(screen.queryByRole('group', { name: 'Next step' })).toBeNull(),
      kind,
      () => fake.externalEdit('r1'),
    );
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    await user.click(await screen.findByRole('button', { name: 'Request more information…' }));
    await user.type(words(), 'Which unit would use it?');
    await reconnect();
    await sleep(150);
    expect(words()).toHaveValue('Which unit would use it?');
    await sleep(500);
    expect(words()).toHaveValue('Which unit would use it?');
    if (kind === 'fails') {
      expect((await screen.findAllByText('We could not refresh this page.')).length).toBeGreaterThan(0);
      readsWork();
    }
    await user.click(within(foot()).getByRole('button', { name: 'Request more information' }));
    await screen.findByText('This request changed. Reload to see what is new.');
    expect(words()).toHaveValue('Which unit would use it?');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(words()).toHaveValue('Which unit would use it?'));
    await sleep(600);
    const before = fake.writes().filter((c) => /transitions/.test(c.path)).length;
    await user.click(within(foot()).getByRole('button', { name: 'Request more information' }));
    await waitFor(() => expect(fake.writes().filter((c) => /transitions/.test(c.path)).length).toBe(before + 1));
    expect(screen.queryByText(/This request changed/)).toBeNull();
  });
});
