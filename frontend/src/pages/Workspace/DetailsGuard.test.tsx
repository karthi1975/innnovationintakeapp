// QA round 7 (H1, H3, H8): Details closes freely over a step typed on the page; only a step typed INSIDE it holds it open.
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

const reopen = { transitionId: 'reopen', label: 'Reopen', allowed: true, reasons: [], reason: 'required' as const };
const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
const assessment = async (extra: Partial<FakeRecord> = {}) => {
  fake.add({ id: 'r1', stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never, extraActions: [reopen], ...extra });
  renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
};
const openDetails = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: /^Details/ }));
  return screen.findByRole('dialog', { name: 'Details' });
};

describe('H1: a step typed on the page does not hold Details open', () => {
  it('a typed foot step: Close, Escape and a press beside the box all shut Details; the step keeps its words and the cursor goes back to Details', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(screen.getByRole('textbox', { name: /Your message to/ }), 'Which unit?');
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull());
    expect(screen.getByRole('textbox', { name: /Your message to/ })).toHaveValue('Which unit?');
    await waitFor(() => expect(screen.getByRole('button', { name: /^Details/ })).toHaveFocus());
    await openDetails(user);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull());
    expect(screen.getByRole('textbox', { name: /Your message to/ })).toHaveValue('Which unit?');
  });

  it('a typed domain step: Details closes too', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.type(screen.getByRole('textbox', { name: /Why should Data review it/ }), 'For Data.');
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull());
    expect(screen.getByRole('textbox', { name: /Why should Data review it/ })).toHaveValue('For Data.');
  });

  it('a step pressed inside Details while the page has a typed step is refused in the box, with what to do', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(screen.getByRole('textbox', { name: /Your message to/ }), 'Which unit?');
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Reopen…' }));
    expect(await within(dialog).findByText('Close Details, then send or cancel the open step.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox')).toBeNull();
  });

  it('typed INSIDE Details: closing is refused, the words are kept, and Cancel leads out', async () => {
    const user = userEvent.setup();
    await assessment();
    const dialog = await openDetails(user);
    await user.click(within(dialog).getByRole('button', { name: 'Reopen…' }));
    await user.type(within(dialog).getByRole('textbox', { name: /Why is it being reopened/ }), 'A colleague asked.');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(await within(dialog).findByText('Send or cancel the open step first. What you wrote in it is kept.')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: /Why is it being reopened/ })).toHaveValue('A colleague asked.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Details' })).toBeNull());
  });
});

describe('H3: the leave warning names only what is there', () => {
  it('a message alone: "Your message is not saved."', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Request more information…' }));
    await user.type(screen.getByRole('textbox', { name: /Your message to/ }), 'Which unit?');
    await user.click(screen.getAllByRole('link', { name: 'Work queue' })[0]!);
    expect(await screen.findByText('Your message is not saved.')).toBeInTheDocument();
  });
});

describe('H8: the pointer sentence goes when nothing is above it', () => {
  it('after Delete it, the refusal is gone', async () => {
    const user = userEvent.setup();
    await assessment();
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.type(screen.getByRole('textbox', { name: /Why should Data review it/ }), 'For Data.');
    await user.click(screen.getByRole('button', { name: 'Innovation' }));
    await user.click(screen.getByRole('button', { name: 'Data' }));
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    await screen.findByText('Open or delete the words above first. Nothing was sent.');
    await user.click(screen.getByRole('button', { name: 'Delete it' }));
    expect(screen.queryByText(/Open or delete the words above first/)).toBeNull();
  });
});
