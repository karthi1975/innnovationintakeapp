/** The reviewer's queue after "Assign to me" from the command bar or the review's own page: it offers no second assign and says nothing changed (QA-known-problems 6, checked here too). */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetOpened } from '../../hooks/openedRow.ts';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeReviewApi;
beforeEach(() => {
  resetSteps();
  resetOpened();
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: /min-width/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
});
afterEach(() => {
  fake.uninstall();
  vi.unstubAllGlobals();
  usePersonaStore.setState({ personaId: null });
});
const preview = () => screen.findByRole('region', { name: 'Preview' });
const saysMine = async () => {
  await waitFor(async () => expect(within(await preview()).queryByRole('button', { name: 'Assign to me' })).toBeNull());
  expect(screen.queryByText(/new\. Show|The list has changed/)).toBeNull();
};

describe("the reviewer's queue after assigning somewhere else", () => {
  it('from the command bar', async () => {
    const user = userEvent.setup();
    renderApp('/domains');
    await within(await preview()).findByRole('button', { name: 'Assign to me' });
    await user.click(screen.getByRole('button', { name: 'Find a request or page' }));
    await user.type(await screen.findByRole('combobox'), 'assign');
    await user.click(await screen.findByRole('option', { name: /^Assign to me: / }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    await saysMine();
  });

  it("from the review's own page", async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/domains');
    await within(await preview()).findByRole('button', { name: 'Assign to me' });
    await router.navigate('/submissions/r1/domains/security');
    await screen.findByRole('button', { name: /^Sign off for/ });
    await user.click(screen.getByRole('button', { name: /^Assign to me/ }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    await router.navigate('/domains');
    await saysMine();
  });
});
