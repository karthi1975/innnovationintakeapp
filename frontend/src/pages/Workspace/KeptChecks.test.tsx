// The coordinator's panel "Answers the requester kept" in the workspace: shown only when there is a kept check, the words of each line,
// Add <domain> through the routing panel's own dialog (with its reason), Dismiss, the keyboard, and axe. The server is the in-test fake.
import type { KeptCheckView } from '@intake/shared/api/workspace';
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { keptCheckLine } from '../../components/routing/AppKeptChecks.tsx';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi, type FakeRecord } from '../../test/fakeWorkspaceApi.ts';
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

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const withData: KeptCheckView = {
  questionId: 'fit.data',
  questionLabel: 'Will it use non-public data in a new way?',
  answerLabel: 'No',
  phrase: 'patient',
  quote: 'Nurses cannot see patient schedules when they plan the day.',
  domains: [{ id: 'data', label: 'Data' }],
};
const noDomain: KeptCheckView = { questionId: 'fit.other', questionLabel: 'Is a contract involved?', answerLabel: 'No', phrase: 'contract' };

const open = async (checks: KeptCheckView[] | undefined, extra: Partial<FakeRecord> = {}) => {
  fake.add({ id: 'r1', stage: 'assessment', ...(checks ? { keptChecks: checks } : {}), ...extra });
  const app = renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
  return app;
};
const writes = (path: RegExp) => fake.writes().filter((c) => path.test(c.path));
/** The element that holds the routing panel and takes focus when the page moves it there. */
const routingPanelHolder = (): HTMLElement => screen.getByRole('region', { name: 'Routing' }).parentElement!;
const panel = () => screen.getByRole('region', { name: 'Answers the requester kept' });

describe('Workspace: answers the requester kept', () => {
  it('shows no panel when there is no open kept check', async () => {
    await open(undefined);
    expect(screen.queryByRole('region', { name: 'Answers the requester kept' })).toBeNull();
    expect(screen.queryByText(/The requester kept/)).toBeNull();
  });

  it('says what was kept, in words, with the sentence the requester wrote', async () => {
    await open([withData]);
    expect(within(panel()).getByRole('heading', { level: 2, name: 'Answers the requester kept' })).toBeInTheDocument();
    expect(within(panel()).getByText('The requester kept “No” for “Will it use non-public data in a new way?” although the description says “Nurses cannot see patient schedules when they plan the day.”')).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'Add Data…: Will it use non-public data in a new way?' })).toHaveTextContent('Add Data…');
    expect(within(panel()).getByRole('button', { name: 'Dismiss: Will it use non-public data in a new way?' })).toHaveTextContent('Dismiss');
  });

  it('names the phrase when the sentence no longer recomputes', async () => {
    await open([noDomain]);
    expect(within(panel()).getByText('The requester kept “No” for “Is a contract involved?” although the description mentions “contract”.')).toBeInTheDocument();
  });

  it('Add <domain> opens the routing panel\'s own dialog, asks for a reason and makes the override; nothing is written before', async () => {
    const user = userEvent.setup();
    await open([withData]);
    await user.click(within(panel()).getByRole('button', { name: /^Add Data…/ }));
    const dialog = await screen.findByRole('alertdialog');
    // The same dialog as "Add IT domains…", with the domain the check offered already ticked.
    expect(within(dialog).getByText(/Add IT domains: INN-2026-/)).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Data' })).toBeChecked();
    expect(writes(/routing/)).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox'), 'The description mentions patient schedules.');
    await user.click(within(dialog).getByRole('button', { name: 'Add Data' }));
    await waitFor(() => expect(writes(/routing\/add/)).toHaveLength(1));
    expect(writes(/routing\/add/)[0]).toMatchObject({ method: 'POST', body: { domains: ['data'], reason: 'The description mentions patient schedules.' } });
  });

  it('Dismiss writes once, removes the panel, says so politely and leaves focus beside it', async () => {
    const user = userEvent.setup();
    await open([withData]);
    await user.click(within(panel()).getByRole('button', { name: /^Dismiss/ }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Answers the requester kept' })).toBeNull());
    expect(writes(/kept-checks/)).toHaveLength(1);
    expect(writes(/kept-checks/)[0]).toMatchObject({ method: 'POST', path: expect.stringContaining('/kept-checks/fit.data/dismiss') });
    expect(await screen.findByText('Dismissed: the check for “Will it use non-public data in a new way?”.')).toBeInTheDocument();
    expect(screen.getByText(/^Dismissed:/).closest('[role="status"]')).toHaveAttribute('aria-live', 'polite');
    expect(routingPanelHolder()).toHaveFocus();
  });

  it('with two checks, dismissing one keeps the other', async () => {
    const user = userEvent.setup();
    await open([withData, noDomain]);
    await user.click(within(panel()).getByRole('button', { name: 'Dismiss: Will it use non-public data in a new way?' }));
    await waitFor(() => expect(within(panel()).queryByText(/non-public data/)).toBeNull());
    expect(within(panel()).getByText(/Is a contract involved\?/)).toBeInTheDocument();
  });

  it('a check with no domain to add offers "Change the routing", which moves focus to the routing panel', async () => {
    const user = userEvent.setup();
    await open([noDomain]);
    await user.click(within(panel()).getByRole('button', { name: /^Change the routing/ }));
    expect(routingPanelHolder()).toHaveFocus();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('is reachable and usable by keyboard alone: Tab reaches Add then Dismiss, Enter acts', async () => {
    const user = userEvent.setup();
    await open([withData]);
    const add = within(panel()).getByRole('button', { name: /^Add Data/ });
    const dismiss = within(panel()).getByRole('button', { name: /^Dismiss/ });
    add.focus();
    await user.tab();
    expect(dismiss).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(writes(/kept-checks/)).toHaveLength(1));
  });

  it('offers no routing change when the routing cannot be changed now, but still lets the coordinator dismiss', async () => {
    await open([withData], { canChangeRouting: false });
    expect(within(panel()).queryByRole('button', { name: /^Add Data/ })).toBeNull();
    expect(within(panel()).getByRole('button', { name: /^Dismiss/ })).toBeInTheDocument();
  });

  it('the meaning is in words, not colour, and it passes axe', async () => {
    const { container } = await open([withData, noDomain]);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('keptCheckLine punctuation', () => {
  const base = { questionId: 'q', questionLabel: 'Q?', answerLabel: 'No', phrase: 'p' };
  it.each([
    ['It uses AI', 'It uses AI”.'],
    ['It uses AI.', 'It uses AI.”'],
    ['Does it use AI?', 'Does it use AI?”'],
    ['It uses AI!', 'It uses AI!”'],
  ])('quote %s', (quote, tail) => {
    expect(keptCheckLine({ ...base, quote })).toMatch(new RegExp(`${tail.replace(/[.?!]/g, '\\$&')}$`));
  });
});
