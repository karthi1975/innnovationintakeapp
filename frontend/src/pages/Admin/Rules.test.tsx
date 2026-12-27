import type { Condition } from '@intake/shared/definitions/types';
import { waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { chooseTab, editorRegion, nav, openEditor, pick, railPanel, selectQuestion, installFakeAdmin } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const rule = () => within(editorRegion()).getByRole('group', { name: 'Show or hide rule' });

/** Add one row to the show or hide rule of the selected question. */
async function addRow(user: User, question: string, how: string, value?: { kind: 'select' | 'type'; value: string }): Promise<void> {
  const builder = rule();
  const before = within(builder).queryAllByRole('combobox', { name: 'Question' }).length;
  await user.click(within(builder).getByRole('button', { name: 'Add a condition' }));
  const pickers = within(builder).getAllByRole('combobox', { name: 'Question' });
  expect(pickers).toHaveLength(before + 1);
  const row = pickers[before]!.parentElement!.parentElement!;
  await user.selectOptions(pickers[before]!, question);
  await user.selectOptions(within(row).getByRole('combobox', { name: 'How to compare' }), how);
  if (value?.kind === 'select') await user.selectOptions(within(row).getByRole('combobox', { name: 'Answer' }), value.value);
  if (value?.kind === 'type') await user.type(within(row).getByRole('spinbutton', { name: 'Value' }), value.value);
}

describe('Rule builder: a valid rule for each kind of question, from lists (Constraints)', () => {
  it('yes/no: "is Yes" sends one setVisibleWhen with a generated reason, and reads back as a sentence', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Does it touch patient data?');
    await addRow(user, 'q.flag', 'yes');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]).toEqual({
      baseRevision: 1,
      draftId: fake().draftOf().start?.id,
      edit: { op: 'setVisibleWhen', questionId: 'q.fact', condition: { label: '“Is a vendor involved?” is Yes', isTrue: { answer: 'q.flag' } } },
    });
    expect(await within(editorRegion()).findByText('In words: “Is a vendor involved?” is Yes.')).toBeInTheDocument();
    expect(within(editorRegion()).getByText(/Shown only when “Is a vendor involved\?” is Yes\./)).toBeInTheDocument();
  });

  it('single choice: only that question\'s own answers are offered', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Anything else we should know?');
    await addRow(user, 'q.flag', 'no');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    // now switch the row to the single-choice question
    const builder = rule();
    await user.selectOptions(within(builder).getByRole('combobox', { name: 'Question' }), 'q.kind');
    const how = within(builder).getByRole('combobox', { name: 'How to compare' });
    expect(within(how).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose how', 'is', 'is one of', 'has been answered']);
    await user.selectOptions(how, 'eq');
    const answer = within(builder).getByRole('combobox', { name: 'Answer' });
    expect(within(answer).getAllByRole('option').map((o) => o.textContent)).toEqual(['Choose an answer', 'Software', 'Process']);
    await user.selectOptions(answer, 'opt.b');
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(fake().edits()[1]!.edit).toMatchObject({ op: 'setVisibleWhen', condition: { eq: [{ answer: 'q.kind' }, 'opt.b'] } });
  });

  it('number: "is more than" with a typed number', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Anything else we should know?');
    await addRow(user, 'q.size', 'gt', { kind: 'type', value: '10' });
    await waitFor(() => expect(fake().edits().length).toBeGreaterThan(0));
    const last = fake().edits().at(-1)!.edit;
    expect(last).toMatchObject({ op: 'setVisibleWhen', questionId: 'q.notes', condition: { gt: [{ answer: 'q.size' }, 10] } });
    expect(await within(editorRegion()).findByText('In words: “How many people will use it?” is more than 10.')).toBeInTheDocument();
  });

  it('multiple choice: "includes" one answer; and any / all / none combine rows', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Anything else we should know?');
    await addRow(user, 'q.tags', 'includes', { kind: 'select', value: 'tag.y' });
    await addRow(user, 'q.flag', 'yes');
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(fake().edits()[1]!.edit).toMatchObject({ condition: { all: [{ includes: [{ answer: 'q.tags' }, 'tag.y'] }, { isTrue: { answer: 'q.flag' } }] } });
    await user.selectOptions(within(rule()).getByRole('combobox', { name: 'Combine with' }), 'any');
    await waitFor(() => expect(fake().edits()).toHaveLength(3));
    expect((fake().edits()[2]!.edit as { condition: Condition }).condition).toMatchObject({ any: [{}, {}] });
    await user.selectOptions(within(rule()).getByRole('combobox', { name: 'Combine with' }), 'none');
    await waitFor(() => expect(fake().edits()).toHaveLength(4));
    expect((fake().edits()[3]!.edit as { condition: Condition }).condition).toMatchObject({ not: { any: [{}, {}] } });
    expect(within(editorRegion()).getByText(/^In words: none of these is true/)).toBeInTheDocument();
  });

  it('an unfinished row sends nothing and says what is missing', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Does it touch patient data?');
    await user.click(within(rule()).getByRole('button', { name: 'Add a condition' }));
    expect(within(rule()).getByText('Not finished: Choose a question.')).toBeInTheDocument();
    await user.selectOptions(within(rule()).getByRole('combobox', { name: 'Question' }), 'q.flag');
    expect(within(rule()).getByText('Not finished: Choose how to compare.')).toBeInTheDocument();
    expect(within(editorRegion()).getByText(/Finish every row to save this rule/)).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
  });

  it('refuses a rule that refers to a later question: it is not offered, and the reason is said', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Is a vendor involved?');
    await user.click(within(rule()).getByRole('button', { name: 'Add a condition' }));
    const options = within(within(rule()).getByRole('combobox', { name: 'Question' })).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Choose a question', 'What is the project called?', 'What will it cost?', 'What kind of work is it?', 'Which areas apply?']);
    expect(options).not.toContain('Does it touch patient data?');
    expect(within(rule()).getByText('Only questions before this one can be used.')).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
  });

  it('a rule already saved against a later question is flagged, not sent again', async () => {
    const user = userEvent.setup();
    fake().openDraft();
    fake().draftOf().definition.questions.find((q) => q.id === 'q.flag')!.visibleWhen = { isTrue: { answer: 'q.fact' } };
    await openEditor(fake());
    await selectQuestion(user, 'Is a vendor involved?');
    expect(within(rule()).getByText('Not finished: That question comes later than this one. Choose an earlier question.')).toBeInTheDocument();
  });

  it('the first question has nothing before it, and says so', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What is the project called?');
    expect(within(rule()).getByText('No question comes before this one, so there is nothing to base a rule on.')).toBeInTheDocument();
  });

  it('removes a rule with one setVisibleWhen null', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Tell us more about the work');
    await user.click(within(rule()).getByRole('button', { name: 'Remove the rule' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toEqual({ op: 'setVisibleWhen', questionId: 'q.detail', condition: null });
  });

  it('"Only when…" makes a required rule with the same builder', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Tell us more about the work');
    const group = within(editorRegion()).getByRole('radiogroup', { name: /Must it be answered/ });
    await user.click(within(group).getByRole('radio', { name: /Only when/ }));
    const builder = within(editorRegion()).getByRole('group', { name: 'Required rule' });
    await user.click(within(builder).getByRole('button', { name: 'Add a condition' }));
    const q = within(builder).getByRole('combobox', { name: 'Question' });
    await user.selectOptions(q, 'q.flag');
    await user.selectOptions(within(builder).getByRole('combobox', { name: 'How to compare' }), 'yes');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toMatchObject({ op: 'setRequired', questionId: 'q.detail', required: { isTrue: { answer: 'q.flag' } } });
  });

  it('shows no raw JSON or code box anywhere in the editor', async () => {
    const user = userEvent.setup();
    const { container } = await openEditor(fake());
    for (const name of ['Does it touch patient data?', 'Tell us more about the work']) {
      await selectQuestion(user, name);
      expect(container.querySelector('pre, code')).toBeNull();
      expect(container.textContent).not.toMatch(/\{"?(isTrue|eq|all|any)"?\s*:/);
    }
    await user.click(within(nav()).getByRole('button', { name: /^Round 1/ }));
    expect(container.querySelector('pre, code')).toBeNull();
  });
});

describe('Try it: sample answers in, the result out, with the deciding parts in words', () => {
  it('explains a result locally and again for the saved draft', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'Does it touch patient data?');
    await addRow(user, 'q.flag', 'yes');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    const tryIt = within(rule()).getByText('Try it');
    await user.click(tryIt);
    const open = tryIt.closest('details')!;
    expect(within(open).getByText('The question would be hidden. Some answers are not given yet.')).toBeInTheDocument();
    expect(within(open).getByText(/was not answered, so the test .* cannot be decided yet\./)).toBeInTheDocument();
    await user.click(within(within(open).getByRole('radiogroup', { name: /Is a vendor involved/ })).getByRole('radio', { name: 'Yes' }));
    expect(within(open).getByText('The question would be shown.')).toBeInTheDocument();
    expect(within(open).getByText(/“Is a vendor involved\?” was answered Yes, so the test “Is a vendor involved\?” is Yes is met\./)).toBeInTheDocument();
    await user.click(within(open).getByRole('button', { name: 'Check with the saved draft' }));
    expect(await within(open).findByText('The saved draft says: The rule is met.')).toBeInTheDocument();
    const call = fake().calls.find((c) => c.path.endsWith('/draft/explain'))!;
    expect(call.body).toMatchObject({ condition: { isTrue: { answer: 'q.flag' } }, answers: { 'q.flag': true } });
  });
});

describe('The dynamic UI: a question gets a rule and the preview follows (Feedback, Gulf of evaluation)', () => {
  it('the preview hides the question once it has a rule, and shows it when the sample answers meet the rule', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await chooseTab(user, 'Preview');
    await pick(user, railPanel('Preview'), 'Preview of', 'v2');
    const preview = () => railPanel('Preview');
    // before: always shown
    expect(within(preview()).getByRole('radiogroup', { name: /Does it touch patient data/ })).toBeInTheDocument();

    await selectQuestion(user, 'Does it touch patient data?');
    await addRow(user, 'q.flag', 'yes');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));

    // after: hidden until the vendor question is answered Yes in the preview
    await waitFor(() => expect(within(preview()).queryByRole('radiogroup', { name: /Does it touch patient data/ })).toBeNull());
    await user.click(within(within(preview()).getByRole('radiogroup', { name: /Is a vendor involved/ })).getByRole('radio', { name: 'Yes' }));
    expect(await within(preview()).findByRole('radiogroup', { name: /Does it touch patient data/ })).toBeInTheDocument();
    expect(within(preview()).getByText(/Shown because: “Is a vendor involved\?” is Yes\./)).toBeInTheDocument();
    // and back
    await user.click(within(within(preview()).getByRole('radiogroup', { name: /Is a vendor involved/ })).getByRole('radio', { name: 'No' }));
    await waitFor(() => expect(within(preview()).queryByRole('radiogroup', { name: /Does it touch patient data/ })).toBeNull());
  });

  it('an option edit shows in the preview at once', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await chooseTab(user, 'Preview');
    await selectQuestion(user, 'What kind of work is it?');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Add an answer' }));
    await user.click(within(railPanel('Preview')).getByRole('button', { name: /Step 3/ }));
    expect(await within(railPanel('Preview')).findByRole('radio', { name: 'Answer 3' })).toBeInTheDocument();
  });
});

describe('Routing rules: plain language, edited with the same builder', () => {
  it('shows the rule as a sentence and edits its reason as one update', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await user.click(within(nav()).getByRole('button', { name: /^Security/ }));
    expect(within(editorRegion()).getByText(/Now: “Does it touch patient data\?” is Yes\./)).toBeInTheDocument();
    const reason = within(editorRegion()).getByRole('textbox', { name: 'Reason shown when it is routed' });
    await user.clear(reason);
    await user.type(reason, 'Patient data is in scope.');
    await user.tab();
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toEqual({ op: 'update', collection: 'routingRule', id: 'd1', set: { reason: 'Patient data is in scope.' } });
  });

  it('a rule decided by hand says so and shows the analyst\'s notice; it offers only closed questions to a computed rule', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await user.click(within(nav()).getByRole('button', { name: /^Project Management/ }));
    expect(within(editorRegion()).getByText(/decides .* by hand/)).toBeInTheDocument();
    await user.click(within(nav()).getByRole('button', { name: /^Security/ }));
    const options = within(within(editorRegion()).getAllByRole('combobox', { name: 'Question' })[0]!).getAllByRole('option').map((o) => o.textContent);
    expect(options).not.toContain('What is the project called?');
    expect(options).toContain('What will it cost?');
    expect(within(editorRegion()).getByText(/Free text is not offered/)).toBeInTheDocument();
  });
});
