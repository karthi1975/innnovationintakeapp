// Words left under a step that is not open stand in the foot as one quiet line each, with "Open it" and "Delete it" (QA round 6).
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

const writes = (path: RegExp) => fake.writes().filter((c) => path.test(c.path));
const routed = () => fake.sampleRows().map((r) => (r.routed === null ? { ...r, routed: false } : r));
const assessment = async (extra: Partial<FakeRecord> = {}) => {
  fake.add({ id: 'r1', stage: 'assessment', rows: routed(), noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never, ...extra });
  renderApp('/submissions/r1/workspace', {});
  await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
};
const DATA = 'Your reason for adding Data is not sent.';
const POINTS = 'Open or delete the words above first. Nothing was sent.';
const lineOf = (text: string) => within(screen.getByText(text).closest('li') as HTMLElement);

/** Data is typed, then Innovation is chosen and Data taken off: Data's words are left behind. */
async function leaveDataBehind(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Data' }));
  await user.type(screen.getByRole('textbox', { name: /Why should Data review it/ }), 'For Data.');
  await user.click(screen.getByRole('button', { name: 'Innovation' }));
  await user.click(screen.getByRole('button', { name: 'Data' }));
}

describe('the line for words that are not in an open step', () => {
  it('there is none while nothing is left behind, and it stands at once when words are', async () => {
    const user = userEvent.setup();
    await assessment();
    expect(screen.queryByText(/is not sent\./)).toBeNull();
    await leaveDataBehind(user);
    expect(screen.getByText(DATA)).toBeInTheDocument();
    expect(lineOf(DATA).getByRole('button', { name: 'Open it' })).toBeInTheDocument();
    expect(lineOf(DATA).getByRole('button', { name: 'Delete it' })).toBeInTheDocument();
  });

  it('Send is refused, and the sentence points to the line (not to an open step); it is said once', async () => {
    const user = userEvent.setup();
    await assessment();
    await leaveDataBehind(user);
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    expect(await screen.findByText(POINTS)).toBeInTheDocument();
    expect(screen.getAllByRole('status').filter((s) => s.textContent === POINTS)).toHaveLength(1);
    expect(screen.queryByText(/Send or cancel the open step first/)).toBeNull();
    expect(writes(/transitions/)).toHaveLength(0);
  });

  it('Open it opens the step with its words; Cancel clears them; Send then goes through', async () => {
    const user = userEvent.setup();
    await assessment();
    await leaveDataBehind(user);
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    await screen.findByText(POINTS);
    await user.click(lineOf(DATA).getByRole('button', { name: 'Open it' }));
    const box = screen.getByRole('textbox', { name: /Why should Data review it/ });
    expect(box).toHaveValue('For Data.');
    await waitFor(() => expect(box).toHaveFocus());
    expect(screen.queryByText(DATA)).toBeNull();
    expect(screen.queryByText(POINTS)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
  });

  it('Delete it removes the words and the line; focus goes to a button in the foot, never the page body', async () => {
    const user = userEvent.setup();
    await assessment();
    await leaveDataBehind(user);
    await user.click(lineOf(DATA).getByRole('button', { name: 'Delete it' }));
    expect(screen.queryByText(DATA)).toBeNull();
    expect(document.body).not.toHaveFocus();
    expect(within(screen.getByRole('group', { name: 'Next step' })).getByRole('button', { name: /^Send to/ })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /^Send to/ }));
    await waitFor(() => expect(writes(/transitions/)).toHaveLength(1));
  });

  it('with another step holding typed words, Open it gives the normal refusal and opens nothing', async () => {
    const user = userEvent.setup();
    await assessment();
    await leaveDataBehind(user);
    await user.click(screen.getByRole('button', { name: 'Remove Security…' }));
    await user.type(screen.getByRole('textbox', { name: /Why should Security not review it/ }), 'Not hosted here.');
    await user.click(lineOf(DATA).getByRole('button', { name: 'Open it' }));
    expect(await screen.findByText('Send or cancel the open step first. What you wrote in it is kept.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Why should Security not review it/ })).toHaveValue('Not hosted here.');
    expect(screen.getByText(DATA)).toBeInTheDocument();
  });

  it('when the domain cannot be chosen any more, Open it shows the words to copy', async () => {
    const user = userEvent.setup();
    await assessment();
    await leaveDataBehind(user);
    await user.type(screen.getByRole('textbox', { name: /Why should Innovation review it/ }), 'Innovation words.');
    fake.externalRoute('r1', 'data');
    await user.click(screen.getByRole('button', { name: /^Add Innovation/ }));
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await screen.findByText(DATA);
    // Reload brought the Innovation step back with its words; they are cancelled, so that nothing else holds the refusal.
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await user.click(lineOf(DATA).getByRole('button', { name: 'Open it' }));
    expect(await screen.findByRole('textbox', { name: 'Your words' })).toHaveValue('For Data.');
    expect(screen.queryByText(DATA)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Done' }));
  });
});

describe("one red button: while a step with a box is open the foot's strong button is not red (B3)", () => {
  const strong = () => screen.getByRole('button', { name: /^Send to/ });
  const variant = () => strong().getAttribute('data-variant');

  it('red with nothing open, quiet while an add, a removal or a back-to-the-rule is open, red again when it closes', async () => {
    const user = userEvent.setup();
    const by = { routed: true, reason: 'Not needed.', by: 'Bea Lin', at: '2026-01-05T10:00:00.000Z' };
    await assessment({ rows: routed().map((r) => (r.domain === 'security' ? { ...r, override: by as never } : r)) });
    expect(variant()).toBe('primary');
    for (const [open, name] of [
      ['Innovation', 'Cancel'],
      ['Remove Security…', 'Cancel'],
      [/^Back to the rule for Security/, 'Cancel'],
    ] as const) {
      await user.click(screen.getByRole('button', { name: open }));
      expect(variant()).toBe('secondary');
      expect(strong()).toBeEnabled();
      await user.click(screen.getByRole('button', { name }));
      expect(variant()).toBe('primary');
    }
  });

  it('with only the quiet line standing Send is the red one', async () => {
    const user = userEvent.setup();
    await assessment();
    await leaveDataBehind(user);
    expect(variant()).toBe('secondary'); // the add step (Innovation) is still open
    await user.click(screen.getByRole('button', { name: 'Innovation' }));
    expect(screen.getByText(DATA)).toBeInTheDocument();
    expect(variant()).toBe('primary');
  });

  it('the confirm button of an open step is the red one, undo included', async () => {
    const user = userEvent.setup();
    await assessment({ undo: { available: true, label: 'Request more information', reasons: [] } as never });
    await user.click(screen.getByRole('button', { name: /^Undo/ }));
    await user.type(screen.getByRole('textbox', { name: /Why are you undoing it/ }), 'A reason.');
    expect(screen.getByRole('button', { name: 'Undo Request more information' })).toHaveAttribute('data-variant', 'primary');
  });
});
