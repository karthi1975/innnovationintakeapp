/** Discard asks only when the saves on their way have landed: it never says "nothing to lose" of words just typed, and no save lands after it. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, openEditor } from '../../test/adminHarness.tsx';
import { api } from '../../services/api.ts';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
type Adapter = (c: { url?: string }) => Promise<unknown>;
const why = () => within(editorRegion()).getByRole('textbox', { name: /^Why we ask/ });
const help = () =>
  fake()
    .draftOf()
    .definition.questions.find((q) => q.id === 'q.cost')!.help;
const pause = () => act(async () => void (await new Promise((done) => setTimeout(done, 60))));

/** Holds every call of this path before it reaches the server, until it is let go. */
function hold(path: RegExp): () => void {
  const real = api.defaults.adapter as unknown as Adapter;
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => (release = done));
  api.defaults.adapter = (async (c: { url?: string }) => {
    if (path.test(c.url ?? '')) await gate;
    return real(c);
  }) as never;
  return () => release();
}
const EDITS = /draft\/edits$/;
const sentDiscards = () => fake().calls.filter((c) => /draft\/discard$/.test(c.path)).length;

/** Types in a box and presses "Discard draft…" without leaving it first. */
async function typeAndAsk(user: User): Promise<HTMLElement> {
  await user.type(why(), 'Budget');
  await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
  return screen.findByRole('alertdialog');
}
const red = (dialog: HTMLElement) => within(dialog).getAllByRole('button').at(-1)!;

describe('Discard with a save on its way', () => {
  it('a save slower than the count: it is counted when it has landed, and nothing is left after the discard', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.cost');
    const release = hold(EDITS);
    const dialog = await typeAndAsk(user);
    await pause();
    expect(dialog).toHaveTextContent('Counting the unpublished changes…');
    expect(dialog).not.toHaveTextContent(/nothing to lose/);
    // pressed at once: nothing is sent before the save has landed
    await user.click(red(dialog));
    expect(sentDiscards()).toBe(0);
    release();
    await waitFor(() => expect(dialog).toHaveTextContent('You will lose 1 unpublished change.'));
    expect(help()).toBe('Budget');
    await user.click(red(dialog));
    await screen.findByText('The draft of Innovation was discarded.');
    await pause();
    expect(help()).not.toBe('Budget');
    expect(await screen.findByText(/· 0 changes$/)).toBeInTheDocument();
  });

  it('a save quicker than the count', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.cost');
    const release = hold(/draft\/diff$/);
    const dialog = await typeAndAsk(user);
    await waitFor(() => expect(help()).toBe('Budget'));
    expect(dialog).toHaveTextContent('Counting the unpublished changes…');
    release();
    await waitFor(() => expect(dialog).toHaveTextContent('You will lose 1 unpublished change.'));
  });

  it('a save that fails is said as an edit not saved, and does not stop the discard', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.cost');
    fake().failEdits = 1;
    const release = hold(EDITS);
    const dialog = await typeAndAsk(user);
    await pause();
    expect(dialog).toHaveTextContent('Counting the unpublished changes…');
    release();
    await waitFor(() => expect(dialog).toHaveTextContent('You will lose edits not saved in 1 item.'));
    await user.click(red(dialog));
    await screen.findByText('The draft of Innovation was discarded.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('a save that never answers does not keep the person in the box, and discards nothing later', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.cost');
    const release = hold(EDITS);
    const dialog = await typeAndAsk(user);
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(why()).toHaveValue('Budget');
    release();
    await waitFor(() => expect(help()).toBe('Budget'));
    await pause();
    expect(sentDiscards()).toBe(0);
  });

  it('a retry that lands while the box is open is counted, also when Discard was pressed before it landed', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.cost');
    fake().failEdits = 1;
    await user.type(why(), 'Budget');
    await user.tab();
    await screen.findByText('Not saved.');
    const release = hold(/\/draft$/); // the retry reads the draft first
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    const dialog = await screen.findByRole('alertdialog');
    await pause();
    await user.click(red(dialog));
    await pause();
    expect(sentDiscards()).toBe(0);
    release();
    await waitFor(() => expect(dialog).toHaveTextContent('You will lose 1 unpublished change.'));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(red(dialog));
    await screen.findByText('The draft of Innovation was discarded.');
    await pause();
    expect(help()).not.toBe('Budget');
  });
});

describe('A discard that was sent', () => {
  const sent = async (user: User, path: () => () => void): Promise<{ dialog: HTMLElement; release: () => void }> => {
    await openEditor(fake(), '?area=question&item=q.cost');
    await user.type(why(), 'Budget');
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    const dialog = await screen.findByRole('alertdialog');
    await waitFor(() => expect(dialog).toHaveTextContent('You will lose 1 unpublished change.'));
    const release = path();
    await user.click(red(dialog));
    return { dialog, release };
  };
  const keep = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Keep editing' });

  it('cannot be walked away from: neither "Keep editing" nor Escape closes the box, and it says "Discarding…"', async () => {
    const user = userEvent.setup();
    const { dialog, release } = await sent(user, () => hold(/draft\/discard$/));
    await waitFor(() => expect(red(dialog)).toHaveTextContent(/^Discarding…$/));
    expect(keep(dialog)).toHaveAttribute('aria-disabled', 'true');
    await user.click(keep(dialog));
    await user.keyboard('{Escape}');
    await pause();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    release();
    await screen.findByText('The draft of Innovation was discarded.');
  });

  it.each([
    ['was refused', 400, 'The draft was not discarded.'],
    ['has no answer in time', undefined, 'We could not tell whether the draft was discarded.'],
  ])('that %s: the box says so, and both buttons and Escape work again', async (_, status, words) => {
    const user = userEvent.setup();
    const { dialog } = await sent(user, () => {
      const real = api.defaults.adapter as unknown as Adapter;
      api.defaults.adapter = (async (c: { url?: string }) => {
        if (!/draft\/discard$/.test(c.url ?? '')) return real(c);
        const answer = status ? ({ status, data: { error: { code: 'VALIDATION', message: 'No.' } } } as never) : undefined;
        throw new AxiosError('timeout of 30000ms exceeded', 'ECONNABORTED', c as never, {}, answer);
      }) as never;
      return () => undefined;
    });
    expect(await within(dialog).findByText(words)).toBeInTheDocument();
    expect(red(dialog)).toHaveTextContent(/^Discard 1 change$/);
    expect(red(dialog)).not.toHaveAttribute('aria-disabled', 'true');
    expect(keep(dialog)).not.toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(why()).toHaveValue('Budget');
  });

  it('while it still waits for saves, Escape closes the box and nothing is discarded', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.cost');
    const release = hold(EDITS);
    await typeAndAsk(user);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    release();
    await waitFor(() => expect(help()).toBe('Budget'));
    expect(sentDiscards()).toBe(0);
  });
});

describe('"Keep theirs" without "See theirs"', () => {
  async function conflict(user: User): Promise<void> {
    await openEditor(fake(), '?area=question&item=q.cost');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { help: 'Theirs' } });
    await user.type(why(), 'Mine');
    await user.tab();
    await screen.findByRole('button', { name: 'Keep theirs' });
  }
  it('reads and shows theirs', async () => {
    const user = userEvent.setup();
    await conflict(user);
    await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
    await waitFor(() => expect(why()).toHaveValue('Theirs'));
    expect(screen.queryByRole('button', { name: 'Keep theirs' })).toBeNull();
    expect(fake().edits()).toHaveLength(1);
  });

  it('when theirs cannot be read, my change still waits', async () => {
    const user = userEvent.setup();
    await conflict(user);
    fake().failDraftRead = true;
    await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
    expect(await screen.findByText(/^We could not read their version just now/)).toBeInTheDocument();
    fake().failDraftRead = false;
    await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
    await waitFor(() => expect(why()).toHaveValue('Theirs'));
    expect(screen.queryByText(/^We could not read their version/)).toBeNull();
  });
});
