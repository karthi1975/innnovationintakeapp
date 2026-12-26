/** Words that cannot be saved yet are kept in the page's memory, per item and field: they are there when the person comes back, and the outline and the publish step say so. */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, openEditor, selectQuestion } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const COST = '?area=question&item=q.cost';
const LONG = 'A short name that is far too long';
const item = (name: RegExp) => within(nav()).getByRole('button', { name });
const cost = () => item(/^What will it cost\?/);
const box = (name: RegExp) => within(editorRegion()).getByRole('textbox', { name });
const builder = (name: string) => within(within(editorRegion()).getByRole('group', { name }));
const away = async (user: User): Promise<void> => {
  await user.click(item(/^Is a vendor involved/));
  await within(editorRegion()).findByRole('heading', { level: 2, name: 'Is a vendor involved?' });
};
async function write(user: User, name: RegExp, words: string): Promise<void> {
  await user.clear(box(name));
  if (words) await user.type(box(name), words);
}
const discardDraft = async (user: User): Promise<void> => {
  await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
  const dialog = within(await screen.findByRole('alertdialog'));
  await waitFor(() => expect(dialog.queryByText(/^Counting/)).toBeNull());
  await user.click(dialog.getByRole('button', { name: /^Discard (\d|the draft)/ }));
  await screen.findByText('The draft of Innovation was discarded.');
};

describe('Words that fail their check are kept for their item', () => {
  it('an empty question wording, with its message', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await write(user, /^Question/, '');
    await away(user);
    expect(cost()).toHaveTextContent('Not saved');
    await user.click(cost());
    expect(box(/^Question/)).toHaveValue('');
    expect(within(editorRegion()).getByText('A question needs wording.')).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
  });

  it('a short name that is too long; "Not saved" comes before "Changed"; sending it forgets it', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await write(user, /^Why we ask/, 'Budget');
    await write(user, /^Short name/, LONG);
    await away(user);
    await waitFor(() => expect(cost()).toHaveTextContent(/Not saved · Changed/));
    await user.click(cost());
    expect(box(/^Short name/)).toHaveValue(LONG);
    expect(within(editorRegion()).getByText(`Up to 24 characters. This is ${LONG.length}.`)).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(1);
    await write(user, /^Short name/, 'Cost');
    await user.tab();
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(cost()).not.toHaveTextContent('Not saved');
    await away(user);
    await user.click(cost());
    expect(box(/^Short name/)).toHaveValue('Cost');
  });

  it('putting the saved words back forgets them', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await write(user, /^Question/, '');
    await user.tab();
    expect(cost()).toHaveTextContent('Not saved');
    await write(user, /^Question/, 'What will it cost?');
    await user.tab();
    expect(cost()).not.toHaveTextContent('Not saved');
    expect(fake().edits()).toHaveLength(0);
  });

  it('Back and Forward keep them, also when the person was still in the box', async () => {
    const user = userEvent.setup();
    const app = await openEditor(fake(), '?area=view&item=v1');
    await selectQuestion(user, 'What will it cost?');
    await write(user, /^Short name/, LONG);
    await act(async () => {
      fireEvent.popState(window);
      await app.router.navigate(-1);
    });
    expect(cost()).toHaveTextContent('Not saved');
    await act(async () => void (await app.router.navigate(1)));
    expect(box(/^Short name/)).toHaveValue(LONG);
    expect(within(editorRegion()).getByText(/^Up to 24 characters\. This is/)).toBeInTheDocument();
  });

  it('a contact with an email that is not one', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=door&item=d1');
    await user.click(within(editorRegion()).getByRole('button', { name: /^Add guidance and contacts for/ }));
    await user.click(await within(editorRegion()).findByRole('button', { name: 'Add a contact' }));
    const names = within(editorRegion()).getAllByRole('textbox', { name: /: name$/ });
    await user.type(names[0]!, 'Help desk');
    await user.tab();
    await away(user);
    const door = item(/^What Security needs/);
    expect(door).toHaveTextContent('Not saved');
    await user.click(door);
    expect(within(editorRegion()).getAllByRole('textbox', { name: /: name$/ })[0]).toHaveValue('Help desk');
  });
});

describe('A condition that is not finished is kept for its item', () => {
  it('a routing condition being added', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=routingRule&item=d1');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Add another condition' }));
    await user.click(builder('New condition').getByRole('button', { name: 'Add a condition' }));
    await user.selectOptions(builder('New condition').getByRole('combobox', { name: 'Question' }), 'q.flag');
    await away(user);
    const rule = item(/^Security/);
    expect(rule).toHaveTextContent('Not saved');
    await user.click(rule);
    expect(builder('New condition').getByRole('combobox', { name: 'Question' })).toHaveValue('q.flag');
    expect(builder('New condition').getByText('Not finished: Choose how to compare.')).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
    await user.click(within(editorRegion()).getByRole('button', { name: 'Discard this condition' }));
    await waitFor(() => expect(item(/^Security/)).not.toHaveTextContent('Not saved'));
  });

  it('a row begun in a routing condition that is there', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=routingRule&item=d1');
    const add = within(editorRegion()).queryByRole('button', { name: 'Add a condition' });
    if (!add) await user.click(within(editorRegion()).getByRole('button', { name: /patient data.*Yes/ }));
    await user.click(within(editorRegion()).getByRole('button', { name: 'Add a condition' }));
    await away(user);
    await user.click(item(/^Security/));
    expect(within(editorRegion()).getByText('Not finished: Choose a question.')).toBeVisible();
  });

  it('a "Required when" condition; finishing it sends it and forgets it', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.notes');
    const notes = () => item(/^Anything else we should know/);
    await user.click(within(editorRegion()).getByRole('radio', { name: /^Only when/ }));
    await user.click(builder('Required rule').getByRole('button', { name: 'Add a condition' }));
    await user.selectOptions(builder('Required rule').getByRole('combobox', { name: 'Question' }), 'q.flag');
    await away(user);
    expect(notes()).toHaveTextContent('Not saved');
    await user.click(notes());
    expect(within(editorRegion()).getByRole('radio', { name: /^Only when/ })).toBeChecked();
    expect(builder('Required rule').getByRole('combobox', { name: 'Question' })).toHaveValue('q.flag');
    expect(fake().edits()).toHaveLength(0);
    await user.selectOptions(builder('Required rule').getByRole('combobox', { name: 'How to compare' }), 'yes');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(notes()).not.toHaveTextContent('Not saved');
  });

  it('is let go when the person chooses Never instead', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.notes');
    await user.click(within(editorRegion()).getByRole('radio', { name: /^Only when/ }));
    await user.click(builder('Required rule').getByRole('button', { name: 'Add a condition' }));
    expect(item(/^Anything else we should know/)).toHaveTextContent('Not saved');
    await user.click(within(editorRegion()).getByRole('radio', { name: 'Never' }));
    await waitFor(() => expect(item(/^Anything else we should know/)).not.toHaveTextContent('Not saved'));
  });

  it('does not bring rows back over a rule that changed meanwhile, and says so', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.notes');
    await user.click(builder('Show or hide rule').getByRole('button', { name: 'Add a condition' }));
    await away(user);
    fake().otherAdminEdit({ op: 'setVisibleWhen', questionId: 'q.notes', condition: { isTrue: { answer: 'q.fact' } } });
    await write(user, /^Why we ask/, 'Vendors');
    await user.tab();
    await screen.findByText(/Bea Lin also changed another item/);
    await user.click(item(/^Anything else we should know/));
    expect(builder('Show or hide rule').getByRole('combobox', { name: 'Question' })).toHaveValue('q.fact');
    expect(within(editorRegion()).getByText(/^The rule changed while you were typing/)).toBeInTheDocument();
    await waitFor(() => expect(item(/^Anything else we should know/)).not.toHaveTextContent('Not saved'));
  });
});

describe("Discard's question", () => {
  it('put away, gives the keyboard back to its button; answered, to the message', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(document.activeElement).toHaveTextContent('Discard draft…'));
    await discardDraft(user);
    await waitFor(() => expect(document.activeElement).toHaveTextContent('The draft of Innovation was discarded.'));
  });
});

describe('When the kept words end, and what publishing says of them', () => {
  it('discarding the draft forgets them', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await write(user, /^Short name/, LONG);
    await away(user);
    expect(cost()).toHaveTextContent('Not saved');
    await discardDraft(user);
    await waitFor(() => expect(within(nav()).queryByText(/Not saved/)).toBeNull());
    await selectQuestion(user, 'What will it cost?');
    expect(box(/^Short name/)).toHaveValue('');
  });

  it('"See theirs" shows their version of that item, and keeps the words of the others', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.flag');
    await write(user, /^Short name/, LONG);
    await user.click(cost());
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    await write(user, /^Short name/, LONG);
    await write(user, /^Why we ask/, 'Budget');
    await user.tab();
    await user.click(await screen.findByRole('button', { name: 'See theirs' }));
    await within(editorRegion()).findByDisplayValue('What is the total cost?');
    expect(box(/^Short name/)).toHaveValue('');
    expect(within(editorRegion()).queryByText(/This is 33/)).toBeNull();
    expect(item(/^What is the total cost/)).not.toHaveTextContent('Not saved');
    expect(item(/^Is a vendor involved/)).toHaveTextContent('Not saved');
  });

  it('an answer to their change of ANOTHER item takes nothing out of the box on screen', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    await write(user, /^Why we ask/, 'Budget');
    await user.tab();
    await screen.findByRole('button', { name: 'Keep theirs' });
    await away(user);
    await write(user, /^Short name/, LONG);
    await user.tab();
    await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
    expect(box(/^Short name/)).toHaveValue(LONG);
    expect(item(/^Is a vendor involved/)).toHaveTextContent('Not saved');
  });

  it('removing the item, or the answer they were in, forgets them', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.kind');
    await write(user, /^Answer 2$/, '');
    await user.tab();
    expect(item(/^What kind of work/)).toHaveTextContent('Not saved');
    await user.click(within(editorRegion()).getByRole('button', { name: /^Remove answer 2/ }));
    await waitFor(() => expect(item(/^What kind of work/)).not.toHaveTextContent('Not saved'));
    await user.click(cost());
    await write(user, /^Short name/, LONG);
    await user.click(within(editorRegion()).getByRole('button', { name: 'Remove this question…' }));
    await user.click(await screen.findByRole('button', { name: 'Remove “What will it cost?”' }));
    await waitFor(() =>
      expect(
        fake()
          .draftOf()
          .definition.questions.some((q) => q.id === 'q.cost'),
      ).toBe(false),
    );
    await waitFor(() => expect(screen.queryByText(/Not saved/)).toBeNull());
  });

  it('the publish step says how many items have such words, publishes as before, and the words stay', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await write(user, /^Why we ask/, 'Budget');
    await write(user, /^Short name/, LONG);
    await user.tab();
    await screen.findByText(/^Saved /);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish…' })).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(screen.getByRole('button', { name: 'Publish…' }));
    const step = within(screen.getByRole('region', { name: /^Publish Innovation version/ }));
    expect(step.getByText('1 item has words that are not saved and will not be published.')).toBeInTheDocument();
    await user.click(step.getByRole('button', { name: /^Publish Innovation version/ }));
    await screen.findByText(/^Published Innovation version 2/);
    expect(cost()).toHaveTextContent('Not saved');
    expect(box(/^Short name/)).toHaveValue(LONG);
  });
});
