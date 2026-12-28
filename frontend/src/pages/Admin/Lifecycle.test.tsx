import type { LintIssue } from '@intake/shared/lint/index';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { chooseTab, editorRegion, nav, navAgain, openEditor, railPanel, selectQuestion, installFakeAdmin } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;

/** Reword "What will it cost?" (one edit). */
async function rewordCost(user: User, to = 'What will it cost in total?'): Promise<void> {
  await selectQuestion(user, 'What will it cost?');
  const box = within(editorRegion()).getByRole('textbox', { name: /^Question/ });
  await user.clear(box);
  await user.type(box, to);
  await user.tab();
}
const saved = () => screen.findByText(/^Saved /);
const publishButton = () => screen.getByRole('button', { name: 'Publish…' });

describe('Checks: errors and warnings in words, linked to the item, and publishing is blocked while errors exist', () => {
  it('removing a question that a page and a rule use lists errors beside links to those items, and blocks Publish', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What kind of work is it?');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Remove this question…' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^Remove “What kind/ }));
    await saved();
    await chooseTab(user, 'Checks');
    const checks = railPanel('Checks');
    expect(within(checks).getByRole('status')).toHaveTextContent(/errors? blocks? publishing/);
    const items = within(checks).getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(1);
    expect(within(checks).getAllByText(/does not exist/).length).toBeGreaterThan(0);
    // each finding goes to the item
    await user.click(within(checks).getByRole('button', { name: 'Go to it, view "v1"' }));
    expect(await within(editorRegion()).findByRole('heading', { name: 'Round 1' })).toBeInTheDocument();
    // publishing is blocked, and says why, in the same place
    expect(publishButton()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/Publishing is unavailable while \d+ errors? (is|are) open\. See Checks\./)).toBeInTheDocument();
    await user.click(publishButton());
    expect(screen.queryByRole('region', { name: /^Publish Innovation version/ })).toBeNull();
    expect(
      fake()
        .writes()
        .filter((c) => c.path.endsWith('/publish')),
    ).toHaveLength(0);
  });

  it('a label that looks like an id is a warning, and "Check with the server" runs the server\'s checks', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user, 'fact.hasAgreement');
    await saved();
    await chooseTab(user, 'Checks');
    expect(within(railPanel('Checks')).getByRole('status')).toHaveTextContent(/No errors\. 1 warning needs acknowledging/);
    expect(within(railPanel('Checks')).getByText(/looks like a technical id/)).toBeInTheDocument();
    await user.click(within(railPanel('Checks')).getByRole('button', { name: 'Check with the server' }));
    await waitFor(() => expect(fake().calls.some((c) => c.method === 'POST' && c.path.endsWith('/draft/lint'))).toBe(true));
  });
});

describe('Changes: the diff in plain language, with Undo this change', () => {
  it('lists what changed against the published version, and undoing a reword is one update that restores it', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user);
    await saved();
    await chooseTab(user, 'Changes');
    const changes = railPanel('Changes');
    expect(await within(changes).findByText('Changed the wording of the question “What will it cost in total?”')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Changes/ })).toHaveTextContent('1');
    await user.click(within(changes).getByRole('button', { name: /Undo this change, What will it cost in total/ }));
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(fake().edits()[1]!.edit).toEqual({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What will it cost?' } });
    expect(await within(changes).findByText(/No changes yet compared with version 1/)).toBeInTheDocument();
  });

  it('undoing an added question removes it; undoing a removed one adds it back where it was', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Remove this question…' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^Remove “What will/ }));
    await saved();
    await chooseTab(user, 'Changes');
    await user.click(await within(railPanel('Changes')).findByRole('button', { name: /Undo this change, What will it cost/ }));
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(fake().edits()[1]!.edit).toMatchObject({ op: 'add', collection: 'question', index: 1, item: { id: 'q.cost', label: 'What will it cost?' } });
  });

  it('undoing a new rule clears it with setVisibleWhen null', async () => {
    const user = userEvent.setup();
    fake().openDraft();
    fake().otherAdminEdit({ op: 'setVisibleWhen', questionId: 'q.size', condition: { isTrue: { answer: 'q.flag' } } }, 'Ada Park');
    await openEditor(fake());
    await chooseTab(user, 'Changes');
    await user.click(await within(railPanel('Changes')).findByRole('button', { name: /Undo this change, How many people/ }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toEqual({ op: 'setVisibleWhen', questionId: 'q.size', condition: null });
  });

  it('"Go to it" opens the item', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user);
    await saved();
    await selectQuestion(user, 'Is a vendor involved?');
    await chooseTab(user, 'Changes');
    await user.click(await within(railPanel('Changes')).findByRole('button', { name: 'Go to it, What will it cost in total?' }));
    expect(await within(editorRegion()).findByRole('heading', { name: 'What will it cost in total?' })).toBeInTheDocument();
  });
});

describe('Publish: the plan first, then one administrator publishes (D-28, D-29)', () => {
  it('says what changes and what happens to started requests, takes notes, and publishes with the current revision', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user);
    await saved();
    await user.click(publishButton());
    const dialog = await screen.findByRole('region', { name: 'Publish Innovation version 2' });
    expect(within(dialog).getByText('Changed the wording of the question “What will it cost in total?”')).toBeInTheDocument();
    expect(within(dialog).getByText('It publishes 1 change. New requests use version 2. The requests already started keep theirs.')).toBeInTheDocument();
    expect(within(dialog).getByText(/cannot be edited or deleted/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    await user.type(within(dialog).getByRole('textbox', { name: /Notes about this version/ }), 'Clearer cost wording');
    await user.click(within(dialog).getByRole('button', { name: 'Publish Innovation version 2' }));
    expect(await screen.findByText(/Published Innovation version 2\./)).toBeInTheDocument();
    const call = fake().calls.find((c) => c.path.endsWith('/draft/publish'))!;
    expect(call.body).toEqual({ baseRevision: 2, draftId: fake().draftOf().start?.id, notes: 'Clearer cost wording' });
    expect(fake().versions.get('innovation')).toHaveLength(2);
    expect(screen.queryByRole('region', { name: /^Publish Innovation version/ })).toBeNull();
  });

  it('warnings must be acknowledged: nothing is sent until the box is ticked, then it goes with acknowledgeWarnings', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user, 'fact.hasAgreement');
    await saved();
    await user.click(publishButton());
    const dialog = await screen.findByRole('region', { name: /^Publish Innovation version/ });
    expect(within(dialog).getByText(/looks like a technical id/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Publish Innovation version 2' }));
    expect(await within(dialog).findByText('Tick the box to say you have read the warnings.')).toBeInTheDocument();
    expect(fake().calls.filter((c) => c.path.endsWith('/publish'))).toHaveLength(0);
    await user.click(within(dialog).getByRole('checkbox', { name: /I have read the warnings/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Publish Innovation version 2' }));
    await screen.findByText(/Published Innovation version 2\./);
    expect(fake().calls.find((c) => c.path.endsWith('/publish'))!.body).toMatchObject({ acknowledgeWarnings: true });
  });

  it('a 422 from the server lists each error sentence in the dialog and publishes nothing', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user);
    await saved();
    const issue: LintIssue = {
      rule: 'routing-example-failed',
      severity: 'error',
      message: 'Routing example "Patient data" fails: expected Security.',
      path: 'routing.examples[0]',
      entity: { kind: 'routing example', id: 'ex1' },
    };
    fake().extraServerErrors = [issue];
    await user.click(publishButton());
    const dialog = await screen.findByRole('region', { name: /^Publish Innovation version/ });
    await user.click(within(dialog).getByRole('button', { name: 'Publish Innovation version 2' }));
    expect(await within(dialog).findByText('It was not published: the draft has errors.')).toBeInTheDocument();
    expect(within(dialog).getByText(/Routing example "ex1": Routing example "Patient data" fails/)).toBeInTheDocument();
    expect(fake().versions.get('innovation')).toHaveLength(1);
  });

  it('a 409 for unacknowledged warnings the server found shows its list in the dialog', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user);
    await saved();
    fake().extraServerWarnings = [
      { rule: 'sample-rubric', severity: 'warning', message: 'A sample rubric is disabled in deployed stages.', path: 'rubrics[0]', entity: { kind: 'rubric', id: 'r1' } },
    ];
    await user.click(publishButton());
    const dialog = await screen.findByRole('region', { name: /^Publish Innovation version/ });
    await user.click(within(dialog).getByRole('button', { name: 'Publish Innovation version 2' }));
    expect(await within(dialog).findByText('It was not published.')).toBeInTheDocument();
    expect(within(dialog).getAllByText(/Rubric "r1": A sample rubric is disabled/).length).toBeGreaterThan(0);
  });

  it('a 409 because someone changed the draft meanwhile says so and offers to read it again', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user);
    await saved();
    await user.click(publishButton());
    const dialog = await screen.findByRole('region', { name: /^Publish Innovation version/ });
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.size', set: { help: 'Why we ask: capacity.' } });
    await user.click(within(dialog).getByRole('button', { name: 'Publish Innovation version 2' }));
    expect(await within(dialog).findByText('It was not published: the draft changed after you opened this step.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Read the draft again' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Publish Innovation version/ })).toBeNull());
    await chooseTab(user, 'Changes');
    expect(await within(railPanel('Changes')).findByText(/Changed the help text of the question “How many people will use it\?”/)).toBeInTheDocument();
  });

  it('Publish is unavailable, with the reason, when nothing has changed', async () => {
    await openEditor(fake());
    expect(publishButton()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('There is nothing to publish yet.')).toBeInTheDocument();
  });
});

describe('Discard the draft: it names the number of changes lost', () => {
  it('asks first, says what is lost, then resets the draft to the published version', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user);
    await saved();
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/You will lose 1 unpublished change\./)).toBeInTheDocument();
    expect(fake().calls.filter((c) => c.path.endsWith('/discard'))).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Discard 1 change' }));
    expect(await screen.findByText('The draft of Innovation was discarded.')).toBeInTheDocument();
    expect(fake().calls.filter((c) => c.path.endsWith('/discard'))).toHaveLength(1);
    expect(within(await navAgain()).getByRole('button', { name: /What will it cost\?/ })).toBeInTheDocument();
  });

  it('Keep editing leaves everything as it was', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await rewordCost(user);
    await saved();
    await user.click(screen.getByRole('button', { name: 'Discard draft…' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(fake().calls.filter((c) => c.path.endsWith('/discard'))).toHaveLength(0);
  });
});

describe('Two administrators: conflicts name who and offer the choice (Learned helplessness)', () => {
  it('the same item changed by someone else: the message names them; See theirs shows theirs; Reapply mine sends mine again', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    const help = within(editorRegion()).getByRole('textbox', { name: /Why we ask/ });
    await user.type(help, 'Why we ask: budget.');
    await user.tab();
    expect(await screen.findByText(/^The question “[^”]*” was changed by someone else\.$/)).toBeInTheDocument();
    expect(screen.getByText(/Bea Lin changed question "q.cost" while you were editing it/)).toBeInTheDocument();
    expect(fake().edits()[0]).toMatchObject({ baseRevision: 1 });
    await user.click(screen.getByRole('button', { name: 'See theirs' }));
    expect(await within(editorRegion()).findByDisplayValue('What is the total cost?')).toBeInTheDocument();
    expect(screen.getByText(/You are looking at their version/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reapply mine' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(fake().edits()[1]).toMatchObject({ baseRevision: 2, edit: { set: { help: 'Why we ask: budget.' } } });
    await waitFor(() => expect(screen.queryByText(/^The question “[^”]*” was changed by someone else\.$/)).toBeNull());
    const q = fake()
      .draftOf()
      .definition.questions.find((x) => x.id === 'q.cost')!;
    expect(q).toMatchObject({ label: 'What is the total cost?', help: 'Why we ask: budget.' });
  });

  it('"Keep theirs" drops my change and says nothing more', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    await user.type(within(editorRegion()).getByRole('textbox', { name: /Why we ask/ }), 'Mine');
    await user.tab();
    await screen.findByRole('button', { name: 'Keep theirs' });
    await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
    expect(screen.queryByRole('button', { name: 'Reapply mine' })).toBeNull();
    expect(fake().edits()).toHaveLength(1);
  });

  it('an edit to a different item by someone else merges silently, with one polite notice', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.size', set: { label: 'How many staff will use it?' } });
    await user.type(within(editorRegion()).getByRole('textbox', { name: /Why we ask/ }), 'Mine');
    await user.tab();
    expect(await screen.findByText('Bea Lin also changed another item while you were working. It is included now.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reapply mine' })).toBeNull();
    expect(await within(nav()).findByRole('button', { name: /How many staff will use it/ })).toBeInTheDocument();
  });
});
