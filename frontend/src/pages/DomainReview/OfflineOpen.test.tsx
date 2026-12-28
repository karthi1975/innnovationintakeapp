/**
 * F1: the page is opened again from the cache while offline (the reads are paused, the cached copy is drawn), the person types, the connection returns
 * and the paused reads start and take their time. The page stays: nothing typed is lost. What it holds is the old version, so a colleague's change made
 * meanwhile is refused once ("changed"), the comment kept, and the retry works.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { comeBackOffline, readsWork, type ReadKind } from '../../test/offlineOpen.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeReviewApi;
beforeEach(() => {
  resetSteps();
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});
const signOff = () => screen.findByRole('button', { name: 'Sign off for Security' });
const comment = () => screen.getByRole('textbox', { name: /comment/i });
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe.each<ReadKind>(['review', 'request', 'both', 'fails'])('review page opened from the cache offline, then the connection returns (%s read)', (kind) => {
  it('keeps the typed comment while the read runs; a colleague change made offline is refused once, then the retry works', async () => {
    const user = userEvent.setup();
    const app = renderApp('/submissions/r1/domains/security');
    await signOff();
    const reconnect = await comeBackOffline(
      app,
      '/domains',
      '/submissions/r1/domains/security',
      () => expect(screen.queryByRole('button', { name: 'Sign off for Security' })).toBeNull(),
      kind,
      () => void (fake.of('security').version += 1),
    );
    await signOff(); // the cached copy is drawn
    await user.type(comment(), 'Looks fine to me');
    await reconnect();
    await sleep(150); // the paused read is under way
    expect(screen.queryByText(/Loading the review/i)).toBeNull();
    expect(comment()).toHaveValue('Looks fine to me');
    await sleep(500);
    if (kind === 'fails') {
      expect(await screen.findAllByText('We could not refresh this page.')).not.toHaveLength(0);
      expect(comment()).toHaveValue('Looks fine to me');
      readsWork();
      await user.click((await screen.findAllByRole('button', { name: 'Try again' }))[0]!);
      await waitFor(() => expect(screen.queryByText('We could not refresh this page.')).toBeNull());
    }
    await user.click(await signOff());
    await screen.findAllByText(/changed since you opened it/i);
    expect(fake.of('security').status).not.toBe('signedOff');
    expect(comment()).toHaveValue('Looks fine to me');
    await sleep(600); // the page reads the review again (slowly), and what it shows is then what it sends
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    expect(fake.of('security').comment).toBe('Looks fine to me');
  });
});
