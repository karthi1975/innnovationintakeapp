/** The server refuses an edit outright (not a conflict): the words stay where they were typed, with its reason, and other words are sent again. A list goes back to what is true. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { editorRegion, installFakeAdmin, nav, openEditor } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const COST = '?area=question&item=q.cost';
const REASON = 'The server does not take this.';
const item = (name: RegExp) => within(nav()).getByRole('button', { name });
const cost = () => item(/^What will it cost/);
const box = (name: RegExp) => within(editorRegion()).getByRole('textbox', { name });
const away = async (user: User): Promise<void> => {
  await user.click(item(/^Is a vendor involved/));
  await within(editorRegion()).findByRole('heading', { level: 2, name: 'Is a vendor involved?' });
};
async function write(user: User, name: RegExp, words: string): Promise<void> {
  await user.clear(box(name));
  if (words) await user.type(box(name), words);
}

let sent = 0;
/** Every edit is refused until `accept`; with `hold`, only once `answer` is called. */
function refuseEdits(hold = false): { accept: () => void; answer: () => void } {
  const real = api.defaults.adapter as unknown as (c: { url?: string }) => Promise<unknown>;
  let on = true;
  let answer = (): void => undefined;
  const held = hold ? new Promise<void>((r) => (answer = r)) : Promise.resolve();
  sent = 0;
  api.defaults.adapter = (async (c: { url?: string }) => {
    if (!/draft\/edits$/.test(c.url ?? '')) return real(c);
    sent += 1;
    if (!on) return real(c);
    await held;
    throw new AxiosError('Bad', '400', c as never, {}, { status: 400, data: { error: { code: 'VALIDATION', message: REASON } }, statusText: '', headers: {}, config: c as never });
  }) as never;
  return { accept: () => (on = false), answer: () => answer() };
}
afterEach(() => (sent = 0));

describe('a text box', () => {
  it('keeps the words with the reason, marks the item, does not send the same words again, and sends other ones', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    const { accept } = refuseEdits();
    await write(user, /^Question/, 'What is the price?');
    await user.tab();
    expect(await within(editorRegion()).findByText(`Not saved. ${REASON}`)).toBeInTheDocument();
    expect(screen.getAllByText(`Not saved. ${REASON}`)).toHaveLength(1); // at the box, and not at the top as well
    expect(box(/^Question/)).toHaveValue('What is the price?');
    expect(cost()).toHaveTextContent('Not saved');
    accept();
    await user.click(box(/^Question/));
    await user.tab();
    expect(sent).toBe(1);
    await write(user, /^Question/, 'What is the full price?');
    await user.tab();
    await waitFor(() => expect(item(/^What is the full price/)).not.toHaveTextContent('Not saved'));
    expect(within(editorRegion()).queryByText(/^Not saved\. /)).toBeNull();
    expect(
      fake()
        .draftOf()
        .definition.questions.find((q) => q.id === 'q.cost')?.label,
    ).toBe('What is the full price?');
  });

  it('keeps them when the item was left before the answer came', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    const { answer } = refuseEdits(true);
    await write(user, /^Question/, 'What is the price?');
    await away(user);
    await act(async () => answer());
    await waitFor(() => expect(cost()).toHaveTextContent('Not saved'));
    await user.click(cost());
    expect(box(/^Question/)).toHaveValue('What is the price?');
    expect(within(editorRegion()).getByText(`Not saved. ${REASON}`)).toBeInTheDocument();
  });

  it('typed on while it was being sent: the newer words stay, without a word about somebody else', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    const { answer, accept } = refuseEdits(true);
    await write(user, /^Question/, 'What is the price?');
    await user.tab();
    await user.type(box(/^Question/), ' In dollars.');
    await act(async () => answer());
    await waitFor(() => expect(cost()).toBeInTheDocument());
    expect(box(/^Question/)).toHaveValue('What is the price? In dollars.');
    expect(within(editorRegion()).queryByText(/Someone else changed/)).toBeNull();
    accept();
    await user.click(box(/^Why we ask/));
    await waitFor(() => expect(item(/^What is the price\? In dollars/)).toBeInTheDocument());
  });

  it('putting the saved words back ends it', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    refuseEdits();
    await write(user, /^Question/, 'What is the price?');
    await user.tab();
    await within(editorRegion()).findByText(`Not saved. ${REASON}`);
    await write(user, /^Question/, 'What will it cost?');
    await user.tab();
    await waitFor(() => expect(cost()).not.toHaveTextContent('Not saved'));
    expect(within(editorRegion()).queryByText(/^Not saved\. /)).toBeNull();
    expect(sent).toBe(1);
  });
});

it('a new contact: its form is there again with the words and the reason, and other words are sent', async () => {
  const user = userEvent.setup();
  await openEditor(fake(), '?area=door&item=d1');
  await user.click(within(editorRegion()).getByRole('button', { name: /^Add guidance and contacts for/ }));
  await user.click(await within(editorRegion()).findByRole('button', { name: 'Add a contact' }));
  const { accept } = refuseEdits();
  await user.type(box(/: name$/), 'Help desk');
  await user.type(box(/: email$/), 'help@example.test');
  await user.tab();
  expect(await within(editorRegion()).findByText(`Not saved. ${REASON}`)).toBeInTheDocument();
  expect([box(/: name$/), box(/: email$/)].map((b) => (b as HTMLInputElement).value)).toEqual(['Help desk', 'help@example.test']);
  expect(item(/^What Security needs/)).toHaveTextContent('Not saved');
  accept();
  await user.click(box(/: name$/));
  await user.tab();
  expect(sent).toBe(1);
  await user.type(box(/: name$/), ' team');
  await user.tab();
  await waitFor(() => expect(fake().draftOf().definition.doorProfiles?.[0]?.contacts[0]?.name).toBe('Help desk team'));
  await waitFor(() => expect(item(/^What Security needs/)).not.toHaveTextContent('Not saved'));
});

describe('a rule', () => {
  const rule = (name: string) => within(within(editorRegion()).getByRole('group', { name }));
  it('keeps its rows with the reason, also when another item was opened; a change of them is sent', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=question&item=q.notes');
    const { accept } = refuseEdits();
    await user.click(rule('Show or hide rule').getByRole('button', { name: 'Add a condition' }));
    await user.selectOptions(rule('Show or hide rule').getByRole('combobox', { name: 'Question' }), 'q.flag');
    await user.selectOptions(rule('Show or hide rule').getByRole('combobox', { name: 'How to compare' }), 'yes');
    expect(await rule('Show or hide rule').findByText(`Not saved. ${REASON}`)).toBeInTheDocument();
    await away(user);
    expect(item(/^Anything else we should know/)).toHaveTextContent('Not saved');
    await user.click(item(/^Anything else we should know/));
    expect(rule('Show or hide rule').getByRole('combobox', { name: 'Question' })).toHaveValue('q.flag');
    expect(rule('Show or hide rule').getByText(`Not saved. ${REASON}`)).toBeInTheDocument();
    accept();
    await user.selectOptions(rule('Show or hide rule').getByRole('combobox', { name: 'How to compare' }), 'no');
    await waitFor(() => expect(item(/^Anything else we should know/)).not.toHaveTextContent('Not saved'));
    expect(rule('Show or hide rule').queryByText(/^Not saved/)).toBeNull();
    expect(fake().edits()).toHaveLength(1);
  });

  it('a condition added to a routing rule comes back with its rows', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), '?area=routingRule&item=d1');
    refuseEdits();
    await user.click(within(editorRegion()).getByRole('button', { name: 'Add another condition' }));
    await user.click(rule('New condition').getByRole('button', { name: 'Add a condition' }));
    await user.selectOptions(rule('New condition').getByRole('combobox', { name: 'Question' }), 'q.flag');
    await user.selectOptions(rule('New condition').getByRole('combobox', { name: 'How to compare' }), 'yes');
    expect(await within(editorRegion()).findByText(`Not saved. ${REASON}`)).toBeInTheDocument();
    expect(rule('New condition').getByRole('combobox', { name: 'Question' })).toHaveValue('q.flag');
    expect(item(/^Security/)).toHaveTextContent('Not saved');
    expect(within(editorRegion()).queryByText(/^The rule changed/)).toBeNull();
  });
});

describe('a list goes back to what is true, and the page says why', () => {
  it('a removal', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    refuseEdits();
    await user.click(within(editorRegion()).getByRole('button', { name: /^Remove this question|^Remove question/ }));
    const dialog = screen.queryByRole('alertdialog');
    if (dialog) await user.click(within(dialog).getByRole('button', { name: /^Remove/ }));
    expect(await screen.findByText(`Not saved. ${REASON}`)).toBeInTheDocument();
    await waitFor(() => expect(cost()).toBeInTheDocument());
    expect(sent).toBe(1);
  });
});
