import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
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

const openBar = async () => {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Find a request or page' }));
  return { user, dialog: await screen.findByRole('dialog') };
};

describe('a reviewer of an IT domain', () => {
  it('finds the requests of their own domain only, with the review as the step, and never reads the intake work list', async () => {
    renderApp('/home');
    const { dialog } = await openBar();
    const step = await within(dialog).findByRole('option', { name: /Open the review: Bedside discharge checklist/ });
    expect(step).toBeInTheDocument();
    expect(fake.calls.some((c) => /\/queues\/[^/]+\/work$/.test(c.path))).toBe(false);
    // only this domain's reads were made
    const reads = fake.calls.filter((c) => c.path.includes('/queues/'));
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((c) => c.path === '/queues/innovation/domains/security')).toBe(true);
    expect(within(dialog).getByRole('option', { name: 'Domain queue' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: 'Work queue' })).toBeNull();
  });

  it('goes to the review by one tap', async () => {
    const { router } = renderApp('/home');
    const { dialog } = await openBar();
    await userEvent.click(await within(dialog).findByRole('option', { name: /Open the review: Bedside discharge checklist/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/r1/domains/security'));
  });
});
