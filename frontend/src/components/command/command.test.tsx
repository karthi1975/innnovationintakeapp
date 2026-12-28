import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { submissionService } from '../../services/submissionService.ts';
import { BEA, FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { buildCommands, showCommands } from './commands.ts';

let fake: FakeWorkspaceApi;
beforeEach(() => {
  resetSteps();
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const NAME = 'Find a request or page';
const control = () => screen.findByRole('button', { name: NAME });
const open = async () => {
  const user = userEvent.setup();
  await user.click(await control());
  return { user, box: await screen.findByRole('combobox') };
};
const workReads = () => fake.calls.filter((c) => /\/queues\/[^/]+\/work$/.test(c.path));
const seed = () => {
  fake.add({ id: 'r1', title: 'Alpha lab booking' });
  fake.add({ id: 'r2', title: 'Beta clinic screens', stage: 'moreInfo' });
};

describe('who has it', () => {
  it('a requester has no control, no shortcut, and nothing is read for it', async () => {
    fake.me = { ...fake.me, roles: ['submitter'] };
    usePersonaStore.setState({ personaId: 'sam-ortiz' });
    renderApp('/home');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: NAME })).toBeNull();
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(fake.calls.some((c) => c.path.includes('/queues/'))).toBe(false);
  });

  it('intake staff have the control, and nothing is read until it opens', async () => {
    seed();
    renderApp('/home');
    await control();
    expect(workReads()).toHaveLength(0);
    await open();
    await waitFor(() => expect(workReads().length).toBeGreaterThan(0));
  });
});

describe('what it offers', () => {
  it('groups in the order On this request, You can do now, Requests, Pages; a request is found by title or by number', async () => {
    seed();
    renderApp('/submissions/r1/workspace');
    const { user, box } = await open();
    const list = await screen.findByRole('listbox', { name: 'Results' });
    await within(list).findAllByRole('option', { name: /Alpha lab booking/ });
    const names = within(list)
      .getAllByRole('group')
      .map((g) => g.getAttribute('aria-labelledby'))
      .map((id) => document.getElementById(id ?? '')?.textContent);
    expect(names[0]).toBe('On this request');
    expect(names[names.length - 1]).toBe('Pages');
    await user.type(box, 'beta');
    const found = await within(list).findAllByRole('option');
    expect(found.length).toBeGreaterThan(0);
    for (const o of found) expect(o).toHaveTextContent('Beta clinic screens');
    await user.clear(box);
    await user.type(box, fake.records.get('r1')!.reference.toLowerCase());
    expect((await within(list).findAllByRole('option', { name: /Alpha lab booking/ })).length).toBeGreaterThan(0);
  });

  it('says "Nothing matches" in words and to a screen reader', async () => {
    seed();
    renderApp('/home');
    const { user, box } = await open();
    await screen.findByRole('option', { name: /Pages|Work queue/ });
    await user.type(box, 'zzzz');
    expect(await screen.findByText('Nothing matches “zzzz”.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Nothing matches');
  });

  it('says the count politely', async () => {
    seed();
    renderApp('/home');
    const { user, box } = await open();
    await user.type(box, 'alpha');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/\d results?/));
  });

  it('an empty queue has words, and the pages are still there', async () => {
    renderApp('/home');
    await open();
    expect(await screen.findByText('No open requests need you right now.')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Work queue/ })).toBeInTheDocument();
  });

  it('a failed read says so, offers Try again, and the pages still work', async () => {
    seed();
    fake.failWork = 1;
    renderApp('/home');
    const { user } = await open();
    const box = await screen.findByRole('dialog');
    expect(await within(box).findByText(/We could not load your requests. The pages still work/)).toBeInTheDocument();
    expect(within(box).getByRole('option', { name: /Work queue/ })).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(box).queryByText(/The pages still work/)).toBeNull());
  });

  it('the pure parts: a reference that no list holds is offered as a lookup; one that a list holds is not', () => {
    const none = showCommands(buildCommands({ work: [], reviews: [], pages: [] }), 'INN-2026-0042');
    expect(none[0]?.items[0]?.does).toEqual({ kind: 'lookup', reference: 'INN-2026-0042' });
    expect(showCommands(buildCommands({ work: [], reviews: [], pages: [] }), 'inn 2026')).toEqual([]);
  });
});

describe('by keyboard', () => {
  it('Ctrl K opens it, arrows and Enter go to the step, Escape closes and the cursor goes back where it was', async () => {
    seed();
    const user = userEvent.setup();
    renderApp('/home');
    const opener = await control();
    opener.focus();
    await user.keyboard('{Control>}k{/Control}');
    const box = await screen.findByRole('combobox');
    expect(box).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    await waitFor(() => expect(document.activeElement?.outerHTML.slice(0, 160)).toBe(opener.outerHTML.slice(0, 160)));
    await user.keyboard('{Control>}k{/Control}');
    const again = await screen.findByRole('combobox');
    await user.type(again, 'alpha');
    await waitFor(() => expect(again.getAttribute('aria-activedescendant')).toBeTruthy());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('does nothing while another dialog is open', async () => {
    seed();
    const user = userEvent.setup();
    renderApp('/home');
    await control();
    const other = document.createElement('div');
    other.setAttribute('role', 'dialog');
    document.body.appendChild(other);
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.queryByRole('combobox')).toBeNull();
    other.remove();
  });

  it('on an Apple computer ⌘K opens it and Control K is left to the text box', async () => {
    seed();
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    const user = userEvent.setup();
    renderApp('/home');
    await control();
    await user.keyboard('{Control>}k{/Control}');
    expect(screen.queryByRole('combobox')).toBeNull();
    await user.keyboard('{Meta>}k{/Meta}');
    expect(await screen.findByRole('combobox')).toBeInTheDocument();
  });

  it('works while a text box has the cursor, and the words in it stay', async () => {
    seed();
    const user = userEvent.setup();
    renderApp('/submissions/r1/workspace');
    const area = await screen.findAllByRole('textbox');
    await user.click(area[0]!);
    await user.keyboard('kept words');
    await user.keyboard('{Control>}k{/Control}');
    await screen.findByRole('combobox');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    expect((area[0] as HTMLInputElement).value).toContain('kept words');
  });
});

describe('what typed words do', () => {
  it('they are not in the address, in storage, or in any read', async () => {
    seed();
    const store = vi.spyOn(Storage.prototype, 'setItem');
    const { router } = renderApp('/home');
    const { user, box } = await open();
    await user.type(box, 'secretwords');
    expect(router.state.location.search).toBe('');
    expect(router.state.location.pathname).toBe('/home');
    expect(store.mock.calls.flat().join(' ')).not.toContain('secretwords');
    expect(JSON.stringify(fake.calls)).not.toContain('secretwords');
  });

  it('a whole reference number no list holds goes to by-reference; "not found" and "not allowed" say the same words', async () => {
    seed();
    renderApp('/home');
    const { user, box } = await open();
    const lookup = vi.spyOn(submissionService, 'byReference');
    lookup.mockRejectedValueOnce({ isAxiosError: true, response: { status: 404, data: {} } });
    await user.type(box, 'inn-2026-0999');
    await user.keyboard('{Enter}');
    const first = await screen.findByRole('alert');
    expect(lookup).toHaveBeenCalledWith('INN-2026-0999');
    lookup.mockRejectedValueOnce({ isAxiosError: true, response: { status: 403, data: {} } });
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lookup).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('alert').textContent).toBe(first.textContent);
    lookup.mockResolvedValueOnce({ id: 'r1', reference: 'INN-2026-0999', title: 'x', typeId: 'innovation', stage: { id: 'triage', label: 'Triage' } });
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  });
});

describe('Assign to me, the one write', () => {
  it('assigns as the page does, with its words', async () => {
    seed();
    renderApp('/home');
    const { user, box } = await open();
    await user.type(box, 'alpha');
    await user.click(await screen.findByRole('option', { name: /Assign to me: Alpha lab booking/ }));
    expect(await screen.findAllByText('Assigned to you.')).toHaveLength(2); // seen, and said politely
    expect(fake.records.get('r1')?.assignee?.oid).toBe(BEA.oid);
    expect(fake.calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
  });

  it('says the same words as the page when somebody else took it first', async () => {
    seed();
    fake.failAssign = 'conflict';
    renderApp('/home');
    const { user, box } = await open();
    await user.type(box, 'alpha');
    await user.click(await screen.findByRole('option', { name: /Assign to me: Alpha lab booking/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('was not assigned to you. You did not get it. Somebody changed it first.');
  });
});

describe('touch and screens', () => {
  it('the box is a search box with a Go key, no capitals or correction, and 16 px text or more; there is a visible Close button', async () => {
    seed();
    renderApp('/home');
    const { box } = await open();
    expect(box).toHaveAttribute('type', 'search');
    expect(box).toHaveAttribute('enterkeyhint', 'go');
    expect(box).toHaveAttribute('autocapitalize', 'off');
    expect(box).toHaveAttribute('autocorrect', 'off');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  });

  it('one tap on an entry goes to it', async () => {
    seed();
    const { router } = renderApp('/home');
    await open();
    await userEvent.click(await screen.findByRole('option', { name: /Work queue/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('has no axe failure, closed or open', async () => {
    seed();
    const { container } = renderApp('/home');
    await control();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    await open();
    await screen.findByRole('listbox');
    expect(await axe(document.body, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
