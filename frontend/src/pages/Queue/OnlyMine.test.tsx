/** "Only mine", opened earlier, shows what was assigned since (QA-known-problems 6): from the preview, its Undo, the command bar and the request's page. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetTravel } from '../../components/motion/index.ts';
import { resetOpened } from '../../hooks/openedRow.ts';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { queueService } from '../../services/queueService.ts';
import { BEA, FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
beforeEach(() => {
  resetTravel();
  resetSteps();
  resetOpened();
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: /min-width/.test(query), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
  fake.add({ id: 't1', title: 'Triage tool', ageDays: 5 });
  fake.add({ id: 'm1', title: 'Mine already', ageDays: 2, assignee: BEA });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const mineButton = () => screen.findByRole('button', { name: 'Only mine' });
/** The request in the list or its preview. */
const row = (title: string) => screen.queryAllByText(title);
/** Opens "Only mine" once, so its list is kept, and goes back to every request. */
const openedEarlier = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findAllByText('Triage tool');
  await user.click(await mineButton());
  await waitFor(() => expect(row('Triage tool')).toHaveLength(0));
  await waitFor(() => expect(row('Mine already').length).toBeGreaterThan(0));
  await user.click(await mineButton());
  await waitFor(() => expect(row('Triage tool').length).toBeGreaterThan(0));
};
const showsIt = async () => {
  await waitFor(() => expect(row('Triage tool').length).toBeGreaterThan(0));
  expect(screen.queryByText(/new\. Show|The list has changed/)).toBeNull();
};
const barAssign = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Find a request or page' }));
  await user.type(await screen.findByRole('combobox'), 'assign triage');
  await user.click(await screen.findByRole('option', { name: /^Assign to me: Triage tool/ }));
  await waitFor(() => expect(fake.records.get('t1')?.assignee?.oid).toBe(BEA.oid));
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
};

describe('"Only mine" after assigning', () => {
  it('from the preview, and its Undo', async () => {
    const user = userEvent.setup();
    renderApp('/');
    await openedEarlier(user);
    await user.click(await screen.findByRole('button', { name: /^Assign to me/ }));
    await user.click(await screen.findByRole('button', { name: /^Undo/ }));
    await waitFor(() => expect(fake.records.get('t1')?.assignee).toBeUndefined());
    await user.click(await screen.findByRole('button', { name: /^Assign to me/ }));
    await screen.findByRole('button', { name: /^Undo/ });
    await user.click(await mineButton());
    await showsIt();
  });

  it('Undo takes it out again of an "Only mine" that was read while it was theirs', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/');
    await screen.findAllByText('Triage tool');
    await user.click(await screen.findByRole('button', { name: /^Assign to me/ }));
    const undo = await screen.findByRole('button', { name: /^Undo/ });
    // Read meanwhile, as another open part of the app could.
    client.setQueryData(['queue', 'innovation', 'work', true], { items: [{ id: 't1' }], total: 1 });
    await user.click(undo);
    await waitFor(() => expect(fake.records.get('t1')?.assignee).toBeUndefined());
    await user.click(await mineButton());
    await waitFor(() => expect(row('Mine already').length).toBeGreaterThan(0));
    expect(row('Triage tool')).toHaveLength(0);
  });

  it('from the command bar, with "Only mine" closed', async () => {
    const user = userEvent.setup();
    renderApp('/');
    await openedEarlier(user);
    await barAssign(user);
    await user.click(await mineButton());
    await showsIt();
  });

  it('from the command bar while "Only mine" is on screen', async () => {
    const user = userEvent.setup();
    renderApp('/?mine=1');
    await waitFor(() => expect(row('Mine already').length).toBeGreaterThan(0));
    expect(row('Triage tool')).toHaveLength(0);
    await barAssign(user);
    await showsIt();
  });

  it("from the request's own page", async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/');
    await openedEarlier(user);
    await router.navigate('/submissions/t1/workspace');
    await user.click(await screen.findByRole('button', { name: /^Assign to me, / }));
    await waitFor(() => expect(within(screen.getByRole('main')).getAllByText(/Assigned to you/).length).toBeGreaterThan(0));
    await router.navigate('/?mine=1');
    await showsIt();
  });

  it("from the request's own page: the list of every request says who has it too", async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/');
    await screen.findAllByText('Triage tool');
    await router.navigate('/submissions/t1/workspace');
    await user.click(await screen.findByRole('button', { name: /^Assign to me, / }));
    await waitFor(() => expect(within(screen.getByRole('main')).getAllByText(/Assigned to you/).length).toBeGreaterThan(0));
    await router.navigate('/?sel=t1');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    await waitFor(() => expect(within(preview).getByText(/^Assigned to/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /^Assign to me/ })).toBeNull();
  });

  it('from the command bar over the list of every request: the row behind it says so, and offers no second "Assign to me"', async () => {
    const user = userEvent.setup();
    renderApp('/?sel=t1');
    await screen.findByRole('button', { name: /^Assign to me/ });
    await barAssign(user);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Assign to me/ })).toBeNull());
    expect(within(await screen.findByRole('region', { name: 'Preview' })).getByText(/^Assigned to/)).toBeInTheDocument();
  });

  it("from the request's own page when the answer was lost: it may have been done, so the lists are read again", async () => {
    const user = userEvent.setup();
    const { router, client } = renderApp('/');
    await openedEarlier(user);
    await router.navigate('/submissions/t1/workspace');
    const press = await screen.findByRole('button', { name: /^Assign to me, / });
    const real = queueService.assign.bind(queueService);
    vi.spyOn(queueService, 'assign').mockImplementationOnce(async (...a) => {
      await real(...a);
      throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
    });
    await user.click(press);
    await waitFor(() => expect(fake.records.get('t1')?.assignee?.oid).toBe(BEA.oid));
    await waitFor(() => expect(client.getQueryState(['queue', 'innovation', 'work', false])?.isInvalidated).toBe(true));
    expect(client.getQueryData(['queue', 'innovation', 'work', true])).toBeUndefined();
  });
});
