/** What was begun in an "Add" box and not added yet is kept for its item too: it is there when the person comes back, and the outline says "Not saved". */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, openEditor as openPage } from '../../test/adminHarness.tsx';
import { seedDoors } from '../../test/doorsAdminFixture.ts';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const openEditor = (search: string) => {
  seedDoors(fake());
  return openPage(fake(), search);
};
const item = (name: RegExp) => within(nav()).getByRole('button', { name });
const box = (name: string | RegExp) => within(editorRegion()).getByRole('textbox', { name });
const list = (name: string | RegExp) => within(editorRegion()).getByRole('combobox', { name });
const button = (name: string | RegExp) => within(editorRegion()).getByRole('button', { name });
const visit = async (user: User, name: RegExp): Promise<void> => {
  await user.click(item(name));
  await waitFor(() => expect(item(name)).toHaveAttribute('aria-current', 'true'));
};
/** To another item and back. */
const awayAndBack = async (user: User, name: RegExp): Promise<void> => {
  await visit(user, /^Rubric/);
  expect(item(name)).toHaveTextContent('Not saved');
  await visit(user, name);
};

describe('What was begun and not added is kept for its item', () => {
  it("the other form's question for a new row", async () => {
    const user = userEvent.setup();
    await openEditor('?area=doorRequirement&item=d1.irq');
    await user.type(box("Other form's question for a new row"), 'Who owns the data?');
    await awayAndBack(user, /^Risk form/);
    expect(box("Other form's question for a new row")).toHaveValue('Who owns the data?');
    expect(fake().edits()).toHaveLength(0);
    await user.click(button('Add a row'));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(item(/^Risk form/)).not.toHaveTextContent('Not saved');
    expect(box("Other form's question for a new row")).toHaveValue('');
  });

  it('a source for a section; once added, nothing is waiting', async () => {
    const user = userEvent.setup();
    await openEditor('?area=doorRequirement&item=d2.case');
    await user.selectOptions(list(/^Question for /), 'q.cost');
    await awayAndBack(user, /^Business case/);
    expect(list(/^Question for /)).toHaveValue('q.cost');
    await user.selectOptions(list(/^Kind of source for /), 'system');
    await awayAndBack(user, /^Business case/);
    expect(list(/^Kind of source for /)).toHaveValue('system');
    await user.click(button(/^Add this source to /));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(item(/^Business case/)).not.toHaveTextContent('Not saved');
  });

  it('a question chosen for a page', async () => {
    const user = userEvent.setup();
    await openEditor('?area=view&item=v1');
    const pick = list('Add a question to this page');
    const id = within(pick)
      .getAllByRole<HTMLOptionElement>('option')
      .find((o) => o.value !== '')!.value;
    const name = new RegExp(
      `^${
        fake()
          .draftOf()
          .definition.views.find((v) => v.id === 'v1')!.title
      }`,
    );
    await user.selectOptions(pick, id);
    await awayAndBack(user, name);
    expect(list('Add a question to this page')).toHaveValue(id);
    await user.click(button('Add to this page'));
    await waitFor(() => expect(item(name)).not.toHaveTextContent('Not saved'));
  });

  it('a new requirement, with what was missing', async () => {
    const user = userEvent.setup();
    await openEditor('?area=door&item=d1');
    await user.selectOptions(list('Kind'), 'externalForm');
    await user.type(box('Name of the requirement'), 'Access form');
    await user.click(button('Add requirement'));
    await awayAndBack(user, /^What Security needs/);
    expect(list('Kind')).toHaveValue('externalForm');
    expect(box('Name of the requirement')).toHaveValue('Access form');
    expect(within(editorRegion()).getByText(/^Say why this IT domain needs it/)).toBeInTheDocument();
    await user.type(box(/^Why this IT domain needs it/), 'To give access.');
    await user.click(button('Add requirement'));
    await waitFor(() => expect(item(/^Access form/)).toHaveAttribute('aria-current', 'true'));
    expect(item(/^What Security needs/)).not.toHaveTextContent('Not saved');
  });

  it('a new kind of document; discarding the draft forgets it', async () => {
    const user = userEvent.setup();
    await openEditor('?area=view&item=v1');
    await visit(user, /^All document kinds/);
    await user.type(box(/^Name of the new kind of document/), 'Contract');
    await awayAndBack(user, /^All document kinds/);
    expect(box(/^Name of the new kind of document/)).toHaveValue('Contract');
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^Discard/ }));
    await waitFor(() => expect(within(nav()).queryByText(/Not saved/)).toBeNull());
    await visit(user, /^All document kinds/);
    expect(box(/^Name of the new kind of document/)).toHaveValue('');
  });
});

describe("The other form's rows", () => {
  it('unsaved words stay with their row when the row above is removed', async () => {
    const user = userEvent.setup();
    await openEditor('?area=doorRequirement&item=d1.irq');
    for (const words of ['First row', 'Second row']) {
      await user.type(box("Other form's question for a new row"), words);
      await user.click(button('Add a row'));
      await within(editorRegion()).findByDisplayValue(words);
    }
    const n = within(editorRegion()).getAllByRole('textbox', { name: /^Other form's question \d/ }).length;
    await user.clear(box(`Other form's question ${n - 1}`));
    await user.tab();
    expect(item(/^Risk form/)).toHaveTextContent('Not saved');
    await user.click(button(new RegExp(`^Remove row ${n - 1}:`)));
    await waitFor(() => expect(box(`Other form's question ${n - 1}`)).toHaveValue('Second row'));
    await waitFor(() => expect(item(/^Risk form/)).not.toHaveTextContent('Not saved'));
  });
  it('and when it is the row under it that has them, they move up with it', async () => {
    const user = userEvent.setup();
    await openEditor('?area=doorRequirement&item=d1.irq');
    await user.type(box("Other form's question for a new row"), 'Second row');
    await user.click(button('Add a row'));
    await user.clear(await within(editorRegion()).findByDisplayValue('Second row'));
    await user.tab();
    await user.click(button(/^Remove row 1:/));
    await waitFor(() => expect(within(editorRegion()).getAllByRole('textbox', { name: /^Other form's question \d/ })).toHaveLength(1));
    expect(box("Other form's question 1")).toHaveValue('');
    await awayAndBack(user, /^Risk form/);
    expect(box("Other form's question 1")).toHaveValue('');
  });
});
