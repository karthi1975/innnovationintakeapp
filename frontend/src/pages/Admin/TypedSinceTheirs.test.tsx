/** "Keep theirs" and "See theirs" take the place of what waited when they were pressed, and of nothing typed since. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, openEditor, selectQuestion } from '../../test/adminHarness.tsx';
import { api } from '../../services/api.ts';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
type Adapter = (c: { url?: string }) => Promise<unknown>;
const box = (name: RegExp) => within(editorRegion()).getByRole('textbox', { name });
const why = () => box(/^Why we ask/);
const short = () => box(/^Short name/);
const saved = () =>
  fake()
    .draftOf()
    .definition.questions.find((q) => q.id === 'q.cost')!;
const pause = () => act(async () => void (await new Promise((done) => setTimeout(done, 60))));
const LONG = 'A short name that is far too long';

/** A conflict on "Why we ask", then this button pressed while the reading of theirs is held. Gives the release. */
async function pressed(user: User, button: 'Keep theirs' | 'See theirs', before?: () => Promise<void>): Promise<() => Promise<void>> {
  await openEditor(fake(), '?area=question&item=q.cost');
  fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { help: 'Theirs' } });
  await user.type(why(), 'Mine');
  await user.tab();
  await screen.findByRole('button', { name: button });
  await before?.();
  const real = api.defaults.adapter as unknown as Adapter;
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => (release = done));
  api.defaults.adapter = (async (c: { url?: string }) => {
    const res = await real(c);
    if (/\/draft$/.test(c.url ?? '')) await gate;
    return res;
  }) as never;
  await user.click(screen.getByRole('button', { name: button }));
  return async () => {
    release();
    await waitFor(() => expect(why()).toHaveValue('Theirs'));
    await pause();
  };
}

describe('Typed in the same item while theirs is being read', () => {
  it('Keep theirs: a change made since still waits, without the one given up, and can be saved', async () => {
    const user = userEvent.setup();
    const read = await pressed(user, 'Keep theirs');
    await user.type(short(), 'Cost');
    await user.tab();
    await read();
    const bar = screen.getByText(/Bea Lin changed the question/).closest('[role="alert"]') as HTMLElement;
    expect(bar).toHaveTextContent(/Short name/i);
    expect(bar).not.toHaveTextContent(/Why we ask/i);
    await user.click(within(bar).getByRole('button', { name: 'Reapply mine' }));
    await waitFor(() => expect(saved().shortLabel).toBe('Cost'));
    expect(saved().help).toBe('Theirs');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reapply mine' })).toBeNull());
  });

  it.each(['Keep theirs', 'See theirs'] as const)('%s: words in a box not left yet stay in it, with the cursor', async (button) => {
    const user = userEvent.setup();
    const read = await pressed(user, button);
    await user.type(short(), 'Cost');
    await read();
    expect(short()).toHaveValue('Cost');
    expect(short()).toHaveFocus();
    await user.tab();
    await user.click(await screen.findByRole('button', { name: 'Reapply mine' }));
    await waitFor(() => expect(saved().shortLabel).toBe('Cost'));
  });

  it('See theirs: a change made since waits with the first one', async () => {
    const user = userEvent.setup();
    const read = await pressed(user, 'See theirs');
    await user.type(short(), 'Cost');
    await user.tab();
    await read();
    await user.click(screen.getByRole('button', { name: 'Reapply mine' }));
    await waitFor(() => expect([saved().shortLabel, saved().help]).toEqual(['Cost', 'Mine']));
  });

  it.each(['Keep theirs', 'See theirs'] as const)('%s: words that fail their check stay when typed since, also after another item was opened', async (button) => {
    const user = userEvent.setup();
    const read = await pressed(user, button);
    await user.type(short(), LONG);
    await user.tab();
    await read();
    expect(short()).toHaveValue(LONG);
    expect(within(editorRegion()).getByText(/^Up to .* This is /)).toBeInTheDocument();
    await selectQuestion(user, 'How many people will use it?');
    await selectQuestion(user, 'What will it cost?');
    expect(short()).toHaveValue(LONG);
  });

  it('Keep theirs: words that failed their check before it was pressed give way', async () => {
    const user = userEvent.setup();
    const read = await pressed(user, 'Keep theirs', async () => {
      await user.type(short(), LONG);
      await user.tab();
    });
    await read();
    expect(short()).not.toHaveValue(LONG);
  });

  it('Keep theirs that could not read: everything still waits', async () => {
    const user = userEvent.setup();
    await pressed(user, 'Keep theirs', async () => void (fake().failDraftRead = true));
    await screen.findByText(/^We could not read their version just now/);
    await user.type(short(), 'Cost');
    await user.tab();
    const bar = screen.getByText(/Bea Lin changed the question/).closest('[role="alert"]')!;
    expect(bar).toHaveTextContent(/Why we ask/i);
    expect(bar).toHaveTextContent(/Short name/i);
  });

  it('Keep theirs after a further change on top of theirs shows theirs again', async () => {
    const user = userEvent.setup();
    const read = await pressed(user, 'See theirs');
    await read();
    await user.clear(why());
    await user.type(why(), 'Mine again');
    await user.tab();
    await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
    await waitFor(() => expect(why()).toHaveValue('Theirs'));
    expect(saved().help).toBe('Theirs');
  });
});
