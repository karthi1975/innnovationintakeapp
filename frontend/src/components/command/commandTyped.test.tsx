// What typed words lead to (QA-known-problems 2 and 3): Enter opens the request before it assigns it, and what was said of one number goes when something else is typed.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { submissionService } from '../../services/submissionService.ts';
import { BEA, FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
beforeEach(() => {
  resetSteps();
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
  // Waits for the requester: no step is due, so nothing but "Assign to me" and the request itself is about it.
  fake.add({ id: 'r1', title: 'Beta clinic screens', stage: 'moreInfo' });
  fake.add({ id: 'r2', title: 'Gamma ward tablets', stage: 'moreInfo' });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async (route = '/home') => {
  const app = renderApp(route);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Find a request or page' }));
  const box = await screen.findByRole('combobox');
  await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Loading'));
  return { ...app, user, box };
};
const writes = () => fake.calls.filter((c) => c.method === 'PUT');
const options = () => screen.getAllByRole('option').map((o) => o.textContent ?? '');
const refused = (status: number) => ({ isAxiosError: true, response: { status, data: {} } });

describe('Enter never assigns by surprise', () => {
  it('typing the title of a request nobody has and pressing Enter opens it; "Assign to me" stands after it', async () => {
    const { router, user, box } = await open();
    await user.type(box, 'beta clinic');
    await screen.findByRole('option', { name: /^Assign to me: Beta clinic screens/ });
    expect(options()[0]).toMatch(/^Beta clinic screens/);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/r1/workspace'));
    expect(writes()).toHaveLength(0);
  });

  it('the same on the request\'s own page', async () => {
    const { user, box } = await open('/submissions/r1/workspace');
    await user.type(box, 'beta clinic');
    await screen.findByRole('option', { name: /^Assign to me: Beta clinic screens/ });
    expect(options()[0]).toMatch(/^Beta clinic screens/);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    expect(writes()).toHaveLength(0);
  });

  it('letters that are only in the words "Assign to me" choose nothing by themselves', async () => {
    const { user, box } = await open();
    await user.type(box, 'to me');
    await screen.findByRole('option', { name: /^Assign to me: Beta/ });
    await user.keyboard('{Enter}');
    expect(writes()).toHaveLength(0);
    expect(box).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{ArrowDown}');
    expect(box).toHaveAttribute('aria-activedescendant');
  });

  it('"assign" and the title reach it: Enter then assigns', async () => {
    const { user, box } = await open();
    await user.type(box, 'assign beta');
    await waitFor(() => expect(options()).toHaveLength(1));
    await user.keyboard('{Enter}');
    expect(await screen.findAllByText('Assigned to you.')).not.toHaveLength(0);
    expect(fake.records.get('r1')?.assignee?.oid).toBe(BEA.oid);
  });
});

describe('what was said of one number goes when something else is typed', () => {
  it('"We could not find" goes at once, and "Nothing matches" is said for the new words', async () => {
    const { user, box } = await open();
    vi.spyOn(submissionService, 'byReference').mockRejectedValueOnce(refused(404));
    await user.type(box, 'itr-2026-9999');
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/We could not find ITR-2026-9999/)).toBeInTheDocument();
    await user.keyboard('{Backspace}');
    expect(screen.queryByText(/We could not find/)).toBeNull();
    await user.clear(box);
    await user.type(box, 'zzzz');
    expect(screen.queryByText(/We could not find/)).toBeNull();
    expect(screen.getByText('Nothing matches “zzzz”.')).toBeInTheDocument();
  });

  it('a late answer to an older number says nothing and moves nobody, and the next look-up does not wait for it', async () => {
    const { router, user, box } = await open();
    let fail: (e: unknown) => void = () => undefined;
    const lookup = vi.spyOn(submissionService, 'byReference').mockImplementationOnce(() => new Promise((_, no) => { fail = no; }));
    await user.type(box, 'itr-2026-9999');
    await user.keyboard('{Enter}');
    expect(await screen.findAllByText('Looking for ITR-2026-9999…')).not.toHaveLength(0);
    await user.type(box, '8');
    expect(screen.queryAllByText(/Looking for/)).toHaveLength(0);
    lookup.mockRejectedValueOnce(refused(404));
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/We could not find ITR-2026-99998/)).toBeInTheDocument();
    fail(refused(404));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/We could not find ITR-2026-9999\./)).toBeNull();
    expect(within(screen.getByRole('dialog')).getAllByRole('alert')).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/home');
  });
});
