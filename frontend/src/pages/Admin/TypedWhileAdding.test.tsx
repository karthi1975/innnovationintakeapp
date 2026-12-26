/** Something is added or copied, and the person types on while the server has not answered: those words are not taken away with the answer. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, openEditor, selectQuestion } from '../../test/adminHarness.tsx';
import { seedDoors } from '../../test/doorsAdminFixture.ts';
import { api } from '../../services/api.ts';

const { fake } = installFakeAdmin();
type Adapter = (c: { url?: string }) => Promise<unknown>;
const box = (name: RegExp) => within(editorRegion()).getByRole('textbox', { name });

/** Holds the answers to edits until they are let go. */
function holdSaves(): () => Promise<void> {
  const real = api.defaults.adapter as unknown as Adapter;
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => (release = done));
  api.defaults.adapter = (async (c: { url?: string }) => {
    const res = await real(c);
    if (/draft\/edits$/.test(c.url ?? '')) await gate;
    return res;
  }) as never;
  return async () => {
    release();
    await act(async () => void (await new Promise((done) => setTimeout(done, 80))));
  };
}

it('a copy of a question: words in a box of the first one are sent when the copy opens', async () => {
  const user = userEvent.setup();
  await openEditor(fake(), '?area=question&item=q.cost');
  const release = holdSaves();
  await user.click(within(editorRegion()).getByRole('button', { name: /^Duplicate/ }));
  await user.type(box(/^Why we ask/), 'Budget');
  await release();
  await waitFor(() => expect(box(/^Question/)).toHaveValue('What will it cost? (copy)'));
  await waitFor(() =>
    expect(
      fake()
        .draftOf()
        .definition.questions.find((q) => q.id === 'q.cost')!.help,
    ).toBe('Budget'),
  );
});

it('a new question: the next one, begun meanwhile, is still there', async () => {
  const user = userEvent.setup();
  await openEditor(fake());
  await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
  await user.type(await within(editorRegion()).findByRole('textbox', { name: /^Question/ }), 'Who pays?');
  const release = holdSaves();
  await user.click(within(editorRegion()).getByRole('button', { name: 'Add this question' }));
  await user.clear(box(/^Question/));
  await user.type(box(/^Question/), 'Who signs?');
  await release();
  await selectQuestion(user, 'What will it cost?');
  await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
  expect(await within(editorRegion()).findByRole('textbox', { name: /^Question/ })).toHaveValue('Who signs?');
});

it('a new question that was added leaves an empty box', async () => {
  const user = userEvent.setup();
  await openEditor(fake());
  await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
  await user.type(await within(editorRegion()).findByRole('textbox', { name: /^Question/ }), 'Who pays?');
  await user.click(within(editorRegion()).getByRole('button', { name: 'Add this question' }));
  await waitFor(() => expect(box(/^Question/)).toHaveValue('Who pays?'));
  await screen.findByText(/^Added “Who pays\?”/);
  await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
  await waitFor(() => expect(box(/^Question/)).toHaveValue(''));
});

it.each([true, false])('a new kind of document: the next name is kept when begun meanwhile (%s)', async (begun) => {
  const user = userEvent.setup();
  seedDoors(fake());
  await openEditor(fake(), '?area=documentKinds');
  const name = /^Name of the new kind of document/;
  await user.type(await within(editorRegion()).findByRole('textbox', { name }), 'Budget sheet');
  const release = holdSaves();
  await user.click(within(editorRegion()).getByRole('button', { name: 'Add a kind of document' }));
  if (begun) {
    await user.clear(box(name));
    await user.type(box(name), 'Risk list');
  }
  await release();
  await waitFor(() => expect(within(editorRegion()).queryByRole('textbox', { name })).toBeNull());
  await user.click(within(nav()).getByRole('button', { name: /^All document kinds/ }));
  expect(await within(editorRegion()).findByRole('textbox', { name })).toHaveValue(begun ? 'Risk list' : '');
});
