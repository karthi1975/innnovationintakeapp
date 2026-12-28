// Second review points: say that a look-up is on its way, a bar that is closed and opened again is not dead, only 403 and 404 mean "the next domain",
// one message at a time after an assign, and a click that had no press of its own acts on the row clicked.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FluentProvider } from '@fluentui/react-components';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { domainService } from '../../services/domainService.ts';
import { submissionService } from '../../services/submissionService.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { AppDialog } from '../common/AppDialog.tsx';
import type { Command } from './commands.ts';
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
const Panel = ({
  commands,
  onChoose,
  outcome = null,
  working = null,
}: {
  commands: readonly Command[];
  onChoose: (c: Command) => void;
  outcome?: never | null;
  working?: string | null;
}) => (
  <FluentProvider theme={utahHealthTheme}>
    <AppDialog open modalType="modal">
      <CommandPanel data={data} commands={commands} outcome={outcome} working={working} onChoose={onChoose} onTyped={() => undefined} onClose={() => undefined} />
    </AppDialog>
  </FluentProvider>
);

describe('P6: a click without a press of its own', () => {
  it('acts on the row clicked, not on one pressed earlier whose click never came (voice control, keyboard)', async () => {
    const chosen = vi.fn();
    render(<Panel commands={[step(1), step(2)]} onChoose={chosen} />);
    fireEvent.pointerDown(await screen.findByRole('option', { name: /Request 2/ })); // dragged away: no click follows
    fireEvent.click(await screen.findByRole('option', { name: /Request 1/ }), { detail: 0 });
    expect(chosen).toHaveBeenCalledWith(expect.objectContaining({ id: 'step:1' }));
  });
});

describe('P2: the words while it works', () => {
  it('says what it is doing, on screen and politely', async () => {
    render(<Panel commands={[step(1)]} onChoose={() => undefined} working="Looking for INN-2026-0999…" />);
    expect(await screen.findAllByText('Looking for INN-2026-0999…')).toHaveLength(2); // seen, and said politely
  });
});

describe('the bar, with a real session', () => {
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
  const open = async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Find a request or page' }));
    return { user, input: await screen.findByRole('combobox') };
  };

  it('P2: closing while a look-up runs and opening again: going to a page works at once', async () => {
    const { router } = renderApp('/home');
    vi.spyOn(submissionService, 'byReference').mockReturnValue(new Promise(() => undefined)); // never answers
    const { user, input } = await open();
    await user.type(input, 'inn-2026-0999');
    await user.keyboard('{Enter}');
    expect(await screen.findAllByText(/Looking for INN-2026-0999/)).not.toHaveLength(0);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    const again = await open();
    expect(screen.queryByText(/Looking for/)).toBeNull();
    await user.type(again.input, 'my requests');
    await user.click(await screen.findByRole('option', { name: 'My requests' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/home'));
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  });

  it('P3: a failure that is not 403 or 404 is "We could not look up", not the next domain', async () => {
    fake.me = { ...fake.me, roles: ['domain:security', 'domain:legal'], domains: ['security', 'legal'] } as never;
    const { router } = renderApp('/domains');
    vi.spyOn(submissionService, 'byReference').mockResolvedValue(found as never);
    const review = vi.spyOn(domainService, 'review').mockRejectedValue(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 500, data: {} } }));
    const { user, input } = await open();
    await user.type(input, 'inn-2026-0999');
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/We could not look up INN-2026-0999/)).toBeInTheDocument();
    expect(review).toHaveBeenCalledTimes(1);
    expect(router.state.location.pathname).toBe('/domains');
  });
});

describe('P4: one message', () => {
  it('after an assign the row is gone, and the panel says "Assigned to you." and not "Nothing matches" as well', async () => {
    render(<Panel commands={[]} onChoose={() => undefined} outcome={{ ok: true, words: 'Assigned to you.' } as never} />);
    const input = await screen.findByRole('combobox');
    await act(async () => void (await userEvent.setup().type(input, 'zzz')));
    expect(await screen.findAllByText('Assigned to you.')).toHaveLength(2);
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
  });
});
