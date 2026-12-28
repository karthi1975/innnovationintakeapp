/** What "Discard" says is lost, and that answering a conflict touches the item of the conflict only. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, openEditor, selectQuestion } from '../../test/adminHarness.tsx';
import { seedDoors } from '../../test/doorsAdminFixture.ts';
import { api } from '../../services/api.ts';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const COST = '?area=question&item=q.cost';
const LONG = 'A short name that is far too long';
const box = (name: RegExp) => within(editorRegion()).getByRole('textbox', { name });
const discard = async (user: User): Promise<HTMLElement> => {
  await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
  const dialog = await screen.findByRole('alertdialog');
  await waitFor(() => expect(within(dialog).queryByText(/^Counting/)).toBeNull());
  return dialog;
};
const button = (dialog: HTMLElement) => within(dialog).getAllByRole('button').at(-1)!;

describe('Discard says what is lost', () => {
  it('nothing, when the draft has no changes', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    const dialog = await discard(user);
    expect(dialog).toHaveTextContent('There is nothing to lose: the draft has no changes.');
    expect(button(dialog)).toHaveTextContent(/^Discard the draft$/);
  });

  it('changes, edits not saved (kept words and an edit that failed) and a new question; and then they are gone', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await user.type(box(/^Why we ask/), 'Budget');
    await user.tab();
    await screen.findByText(/^Saved /);
    await user.type(box(/^Short name/), LONG);
    await selectQuestion(user, 'How many people will use it?');
    fake().failEdits = 1;
    await user.type(box(/^Why we ask/), 'Size');
    await user.tab();
    await screen.findByText('Not saved.');
    await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
    await user.type((await within(editorRegion()).findAllByRole('textbox'))[0]!, 'Who pays?');
    const dialog = await discard(user);
    expect(dialog).toHaveTextContent('You will lose 1 unpublished change, edits not saved in 2 items and a new question that is not added.');
    expect(button(dialog)).toHaveTextContent(/^Discard 1 change$/);
    await user.click(button(dialog));
    await screen.findByText('The draft of Innovation was discarded.');
    await waitFor(() => expect(within(nav()).queryByText(/Not saved/)).toBeNull());
    await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
    expect((await within(editorRegion()).findAllByRole('textbox'))[0]).toHaveValue('');
  });

  it('only edits not saved, with no change to count', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await user.type(box(/^Short name/), LONG);
    const dialog = await discard(user);
    expect(dialog).toHaveTextContent('You will lose edits not saved in 1 item.');
    expect(button(dialog)).toHaveTextContent(/^Discard the draft$/);
  });
});

describe('Answering a conflict', () => {
  /** A conflict on What will it cost?, then another item opened. */
  async function conflict(user: User): Promise<void> {
    await openEditor(fake(), COST);
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { help: 'Theirs' } });
    await user.type(box(/^Why we ask/), 'Mine');
    await user.tab();
    await screen.findByRole('button', { name: 'See theirs' });
  }

  it('"See theirs" leaves the words typed in another item while it reads', async () => {
    const user = userEvent.setup();
    await conflict(user);
    const real = api.defaults.adapter as unknown as (c: { url?: string }) => Promise<unknown>;
    let release = (): void => undefined;
    const gate = new Promise<void>((done) => (release = done));
    api.defaults.adapter = (async (c: { url?: string }) => {
      const res = await real(c);
      if (/\/draft$/.test(c.url ?? '')) await gate;
      return res;
    }) as never;
    await user.click(screen.getByRole('button', { name: 'See theirs' }));
    await selectQuestion(user, 'How many people will use it?');
    await user.type(box(/^Why we ask/), 'Size');
    release();
    await screen.findByText(/You are looking at their version/);
    expect(box(/^Why we ask/)).toHaveValue('Size');
    expect(box(/^Why we ask/)).toHaveFocus();
    await user.tab();
    await waitFor(() =>
      expect(
        fake()
          .draftOf()
          .definition.questions.find((q) => q.id === 'q.size')!.help,
      ).toBe('Size'),
    );
    await selectQuestion(user, 'What will it cost?');
    expect(box(/^Why we ask/)).toHaveValue('Theirs');
  });
});

describe('Small words', () => {
  it('one is not plural in the outline', async () => {
    seedDoors(fake());
    await openEditor(fake());
    expect(within(nav()).getAllByText(/^1 requirement$/).length).toBeGreaterThan(0);
    expect(within(nav()).queryByText(/^1 (requirements|questions|stages)$/)).toBeNull();
    expect(within(nav()).getByText(/^1 question$/)).toBeInTheDocument();
  });

  it('the version the app came with has no person as its author', async () => {
    const user = userEvent.setup();
    fake().versions.get('innovation')![0]!.publishedBy = 'system:seed';
    await openEditor(fake());
    await user.click(screen.getByRole('button', { name: 'Version history' }));
    expect(await screen.findByText(/^Set up with the app, /)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'All versions' }));
    expect(await screen.findByRole('cell', { name: 'Set up with the app' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'View version 1' }));
    expect(await screen.findByText(/^Read only\. Set up with the app on /)).toBeInTheDocument();
    expect(screen.queryByText(/system:seed/)).toBeNull();
  });

  it('the green "was discarded" line goes away when the person edits again, and what they type stays', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await user.type(box(/^Why we ask/), 'Budget');
    await user.tab();
    await screen.findByText(/^Saved /);
    await user.click(button(await discard(user)));
    await screen.findByText('The draft of Innovation was discarded.');
    await selectQuestion(user, 'How many people will use it?');
    expect(screen.getByText('The draft of Innovation was discarded.')).toBeInTheDocument();
    await user.type(box(/^Why we ask/), 'Fresh words');
    await waitFor(() => expect(screen.queryByText('The draft of Innovation was discarded.')).toBeNull());
    expect(box(/^Why we ask/)).toHaveValue('Fresh words');
  });
});
