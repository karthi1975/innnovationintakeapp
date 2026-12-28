// Review findings M1-M5 and the small ones: a held or repeated Enter, an entry kept by its id, input-method text, the sign-in page, two domains.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionBehindContext } from '../../hooks/useAutosaveSession.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { submissionService } from '../../services/submissionService.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { BEA, FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { AppDialog } from '../common/AppDialog.tsx';
import { AppCommandBar } from './AppCommandBar.tsx';
import { buildCommands, type Command } from './commands.ts';
import { CommandPanel } from './CommandPanel.tsx';
import type { CommandData } from './useCommandData.ts';

const data: CommandData = { state: 'ready', work: [], reviews: [], domainLabels: new Map(), empty: false, cut: false, retry: () => undefined };
const step = (n: number): Command => ({
  id: `step:${n}`,
  group: 'You can do now',
  label: `Assign to me: Request ${n}`,
  note: `ITR-2026-000${n}`,
  does: { kind: 'go', href: `/r${n}` },
});

function Panel({ commands, onChoose }: { commands: readonly Command[]; onChoose: (c: Command) => void | Promise<void> }) {
  return (
    <FluentProvider theme={utahHealthTheme}>
      <AppDialog open modalType="modal">
        <CommandPanel data={data} commands={commands} outcome={null} working={null} onChoose={onChoose} onTyped={() => undefined} onClose={() => undefined} />
      </AppDialog>
    </FluentProvider>
  );
}
const box = () => screen.findByRole('combobox');

describe('M1: Enter that is held or repeated, and two Enters in one tick', () => {
  it('ignores a repeated Enter, and a second Enter in the same tick sends one choice', async () => {
    const chosen = vi.fn(() => new Promise<void>((r) => setTimeout(r, 30)));
    render(<Panel commands={[step(1), step(2), step(3)]} onChoose={chosen} />);
    const input = await box();
    fireEvent.keyDown(input, { key: 'Enter', repeat: true });
    expect(chosen).not.toHaveBeenCalled();
    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    expect(chosen).toHaveBeenCalledTimes(1);
  });

  it('after a choice nothing is active until the person moves or types, so Enter does nothing', async () => {
    const chosen = vi.fn(async () => undefined);
    const assign = (n: number): Command => ({ ...step(n), does: { kind: 'assign', source: 'work', item: {} as never } });
    render(<Panel commands={[assign(1), assign(2)]} onChoose={chosen} />);
    const input = await box();
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // "Assign to me" is never what Enter means before the person moves
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(input).not.toHaveAttribute('aria-activedescendant'));
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(chosen).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await waitFor(() => expect(input).toHaveAttribute('aria-activedescendant'));
  });
});

describe('M2: the active entry is kept by what it is, not where it is', () => {
  it('a list read again with a new first entry does not move the choice', async () => {
    const chosen = vi.fn();
    const { rerender } = render(<Panel commands={[step(1), step(2), step(3)]} onChoose={chosen} />);
    const input = await box();
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // step 2
    rerender(<Panel commands={[step(9), step(1), step(2), step(3)]} onChoose={chosen} />);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(chosen).toHaveBeenCalledWith(expect.objectContaining({ id: 'step:2' }));
  });

  it('when the chosen entry is gone nothing is active, and Enter does nothing', async () => {
    const chosen = vi.fn();
    const { rerender } = render(<Panel commands={[step(1), step(2), step(3)]} onChoose={chosen} />);
    const input = await box();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    rerender(<Panel commands={[step(1), step(3)]} onChoose={chosen} />);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(chosen).not.toHaveBeenCalled();
  });

  it('a tap acts on the row that was drawn when the finger went down, not on one that slid under it', async () => {
    const chosen = vi.fn();
    const { rerender } = render(<Panel commands={[step(1), step(2)]} onChoose={chosen} />);
    await box();
    const second = await screen.findByRole('option', { name: /Request 2/ });
    fireEvent.pointerDown(second);
    rerender(<Panel commands={[step(9), step(1), step(2)]} onChoose={chosen} />);
    fireEvent.click(await screen.findByRole('option', { name: /Request 9/ }), { detail: 1 });
    expect(chosen).toHaveBeenCalledWith(expect.objectContaining({ id: 'step:2' }));
  });
});

describe('M3: Enter that accepts input-method text', () => {
  it('does nothing while composing (isComposing, or key code 229)', async () => {
    const chosen = vi.fn();
    render(<Panel commands={[step(1)]} onChoose={chosen} />);
    const input = await box();
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    expect(chosen).not.toHaveBeenCalled();
  });
});

describe('the small ones', () => {
  it('names each group (the ids have no spaces, so the name is computed)', async () => {
    render(<Panel commands={[step(1), { id: 'page:/x', group: 'Pages', label: 'Work queue', note: '', does: { kind: 'go', href: '/x' } }]} onChoose={() => undefined} />);
    await box();
    expect(await screen.findByRole('group', { name: 'You can do now' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Pages' })).toBeInTheDocument();
  });

  it('says in words, and politely, when a group was cut at 12', async () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ ...step(i + 1), id: `step:${i + 1}`, label: `Open: Request ${i + 1}`, does: { kind: 'go', href: '/r' } }) as Command);
    render(<Panel commands={many} onChoose={() => undefined} />);
    const input = await box();
    await userEvent.type(input, 'request');
    expect(await screen.findAllByText('Showing the first 12. Type more to narrow it.')).not.toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent('Showing the first 12. Type more to narrow it.');
  });
});

describe('M4: the session ends with the bar open', () => {
  let fake: FakeWorkspaceApi;
  beforeEach(() => {
    resetSteps();
    fake = new FakeWorkspaceApi();
    fake.install();
    usePersonaStore.setState({ personaId: 'bea-lin' });
  });
  afterEach(() => {
    fake.uninstall();
    usePersonaStore.setState({ personaId: null });
    document.documentElement.style.overflow = '';
  });
  const bar = (behind: boolean) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FluentProvider theme={utahHealthTheme}>
        <SessionBehindContext.Provider value={behind}>
          <MemoryRouter>
            <AppCommandBar pages={[{ to: '/', label: 'Home' }]} />
          </MemoryRouter>
        </SessionBehindContext.Provider>
      </FluentProvider>
    </QueryClientProvider>
  );

  it('releases the page, closes, and does not open again by itself when the person is back', async () => {
    void BEA;
    const { rerender } = render(bar(false));
    await userEvent.click(await screen.findByRole('button', { name: 'Find a request or page' }));
    await screen.findByRole('combobox');
    expect(document.documentElement.style.overflow).toBe('hidden');
    rerender(bar(true));
    await waitFor(() => expect(document.documentElement.style.overflow).toBe(''));
    rerender(bar(false));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('Ctrl K on the sign-in page does nothing: no lock, no read', async () => {
    render(bar(true));
    await new Promise((r) => setTimeout(r, 20));
    const before = fake.calls.length;
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'k', metaKey: true });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(document.documentElement.style.overflow).toBe('');
    expect(fake.calls.slice(before).some((c) => c.path.includes('/queues/'))).toBe(false);
  });

  it('gives the page back when the bar goes away for any reason (it is taken out of the page)', async () => {
    const { unmount } = render(bar(false));
    await userEvent.click(await screen.findByRole('button', { name: 'Find a request or page' }));
    await screen.findByRole('combobox');
    unmount();
    expect(document.documentElement.style.overflow).toBe('');
  });
});

describe('M5: a reviewer of two domains', () => {
  const row = (domain: string, assignedToMe = false) =>
    ({
      id: 'r1',
      typeId: 'innovation',
      reference: 'ITR-2026-0001',
      title: 'Bedside checklist',
      submitterName: 'Sam',
      domain,
      reviewStatus: 'awaiting',
      assignedToMe,
      version: 1,
    }) as never;
  it('names the domain on the rows for one request, and every id and name is its own', () => {
    const labels = new Map([
      ['security', 'Security'],
      ['compliance', 'Compliance'],
    ]);
    const all = buildCommands({ work: [], reviews: [row('security'), row('compliance')], pages: [], domainLabels: labels });
    const ids = all.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = all.map((c) => `${c.label} ${c.note}`);
    expect(new Set(names).size).toBe(names.length);
    expect(all.find((c) => c.id.startsWith('review:r1:compliance'))?.label).toContain('Compliance');
    expect(all.find((c) => c.id.startsWith('assignReview:r1:security'))?.label).toContain('Security');
  });
  it('says nothing of the domain for a reviewer of one', () => {
    const all = buildCommands({ work: [], reviews: [row('security')], pages: [], domainLabels: new Map([['security', 'Security']]) });
    expect(all.every((c) => !/Security/.test(c.label))).toBe(true);
  });
});

describe('B: where a whole reference number opens, and a look-up that is not wanted any more', () => {
  let fake: FakeWorkspaceApi;
  beforeEach(() => {
    resetSteps();
    fake = new FakeWorkspaceApi();
    fake.install();
    usePersonaStore.setState({ personaId: 'bea-lin' });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    fake.uninstall();
    usePersonaStore.setState({ personaId: null });
  });
  const found = { id: 'rz', reference: 'INN-2026-0999', title: 'x', typeId: 'innovation', stage: { id: 'triage', label: 'Triage' } };
  const lookUp = async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Find a request or page' }));
    const input = await screen.findByRole('combobox');
    await user.type(input, 'inn-2026-0999');
    return { user, input };
  };

  it('opens the workspace for intake staff (not the submitter page)', async () => {
    const { router } = renderApp('/home');
    vi.spyOn(submissionService, 'byReference').mockResolvedValue(found as never);
    const { user } = await lookUp();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/rz/workspace'));
  });

  it('does not move the person when the bar was closed while the look-up ran', async () => {
    const { router } = renderApp('/home');
    let answer: (v: never) => void = () => undefined;
    vi.spyOn(submissionService, 'byReference').mockReturnValue(new Promise((r) => (answer = r as never)));
    const { user } = await lookUp();
    await user.keyboard('{Enter}');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    await act(async () => answer(found as never));
    await new Promise((r) => setTimeout(r, 50));
    expect(router.state.location.pathname).toBe('/home');
  });

  it('a page one is already on is not opened again (its address keeps what it says)', async () => {
    const { router } = renderApp('/home?view=mine');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Find a request or page' }));
    await user.type(await screen.findByRole('combobox'), 'my requests');
    await user.click(await screen.findByRole('option', { name: 'My requests' }));
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    expect(router.state.location.search).toBe('?view=mine');
  });

  it('says who has a request that somebody else has, on the Assign to me row', async () => {
    fake.add({ id: 'r1', title: 'Alpha lab booking', assignee: { oid: 'other', name: 'Kim Roe' } } as never);
    renderApp('/home');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Find a request or page' }));
    await user.type(await screen.findByRole('combobox'), 'alpha');
    expect(await screen.findByRole('option', { name: /Assign to me: Alpha lab booking.*Now with Kim Roe/ })).toBeInTheDocument();
  });
});
