import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { chooseTab, editorRegion, nav, noContrast, openEditor, pick, railPanel, selectQuestion, installFakeAdmin } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();

describe('Editor: layout and the area navigator', () => {
  it('has three parts: a navigator with counts and search, the editor, and Preview / Checks / Changes', async () => {
    await openEditor(fake());
    const n = nav();
    for (const h of ['Questions (9)', 'Pages (2)', 'Routing rules (2)', 'Workflow and rubric']) expect(within(n).getByRole('heading', { name: h })).toBeInTheDocument();
    expect(within(n).getByRole('searchbox', { name: 'Search the definition' })).toBeInTheDocument();
    expect(within(n).getByText('Basics (4)')).toBeInTheDocument();
    expect(within(n).getByText('Risk (5)')).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Preview', expect.stringMatching(/^Checks/), expect.stringMatching(/^Changes/)]);
    expect(screen.getByText('Changes apply only to requests started after you publish.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Innovation');
  });

  it('search narrows the list and says when nothing matches', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await user.type(within(nav()).getByRole('searchbox', { name: 'Search the definition' }), 'vendor');
    expect(within(nav()).getByRole('button', { name: /Is a vendor involved/ })).toBeInTheDocument();
    expect(within(nav()).queryByRole('button', { name: /What will it cost/ })).toBeNull();
    await user.clear(within(nav()).getByRole('searchbox', { name: 'Search the definition' }));
    await user.type(within(nav()).getByRole('searchbox', { name: 'Search the definition' }), 'zzz');
    expect(within(nav()).getByText('Nothing matches “zzz”.')).toBeInTheDocument();
  });

  it('workflow and rubric are read-only views that say so, with no code box', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await user.click(within(nav()).getByRole('button', { name: /^Workflow \(/ }));
    expect(await screen.findByText('The workflow is shown here to read. It cannot be edited yet.')).toBeInTheDocument();
    expect(within(editorRegion()).queryByRole('textbox')).toBeNull();
    await user.click(within(nav()).getByRole('button', { name: /^Rubric/ }));
    expect(await screen.findByText('The rubric is shown here to read. It cannot be edited yet.')).toBeInTheDocument();
    expect(within(editorRegion()).queryByRole('textbox')).toBeNull();
  });

  it('passes axe', async () => {
    const user = userEvent.setup();
    const { container } = await openEditor(fake());
    await selectQuestion(user, 'Is a vendor involved?');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('Editor: each question edit is one typed operation with the current revision, and the preview follows', () => {
  it('rewording a question sends exactly one update with baseRevision, saves in words, and the preview shows it', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await chooseTab(user, 'Preview');
    await pick(user, railPanel('Preview'), 'Preview of', 'v2');
    await selectQuestion(user, 'How many people will use it?');
    const box = within(editorRegion()).getByRole('textbox', { name: /^Question/ });
    await user.clear(box);
    await user.type(box, 'How many staff will use it?');
    await user.tab();
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]).toEqual({ baseRevision: 1, draftId: fake().draftOf().start?.id, edit: { op: 'update', collection: 'question', id: 'q.size', set: { label: 'How many staff will use it?' } } });
    expect(await screen.findByText(/^Saved /)).toBeInTheDocument();
    expect(within(railPanel('Preview')).getByText('How many staff will use it?')).toBeInTheDocument();
    expect(within(railPanel('Preview')).getByText('Edited just now')).toBeInTheDocument();
  });

  it('a second edit goes with the revision the first one returned', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    const help = within(editorRegion()).getByRole('textbox', { name: /Why we ask/ });
    await user.type(help, 'Why we ask: budget.');
    await user.tab();
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    await user.click(within(editorRegion()).getByRole('button', { name: 'Move down' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(
      fake()
        .edits()
        .map((e) => e.baseRevision),
    ).toEqual([1, 2]);
    expect(fake().edits()[1]?.edit).toMatchObject({ op: 'move', collection: 'question', id: 'q.cost', toIndex: 2 });
  });

  it('a short name over 24 characters is refused beside the box and nothing is sent', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    await user.type(within(editorRegion()).getByRole('textbox', { name: /^Short name/ }), 'This short name is far too long');
    await user.tab();
    expect(await within(editorRegion()).findByText(/Up to 24 characters\. This is 31\./)).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
  });

  it('changing the answer type is one update that also supplies answers for a choice, and offers only the registry types', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    const type = within(editorRegion()).getByRole('combobox', { name: 'Answer type' });
    expect(
      within(type)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toContain('Yes or No, then describe');
    await user.selectOptions(type, 'singleChoice');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    const edit = fake().edits()[0]!.edit;
    expect(edit).toMatchObject({ op: 'update', id: 'q.cost', set: { type: 'singleChoice' } });
    expect(await within(editorRegion()).findByRole('group', { name: 'Answers to choose from' })).toBeInTheDocument();
  });

  it('adds, edits and removes answers of a choice question, each as one update of its answers', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What kind of work is it?');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Add an answer' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect((fake().edits()[0]!.edit as { set: { options: unknown[] } }).set.options).toHaveLength(3);
    await user.click(within(editorRegion()).getByRole('button', { name: /^Remove answer 1: Software/ }));
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect((fake().edits()[1]!.edit as { set: { options: unknown[] } }).set.options).toHaveLength(2);
  });

  it('adding a question creates it in the chosen section with an id made from its words, and selects it', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
    await user.type(within(editorRegion()).getByRole('textbox', { name: /^Question/ }), 'Who sponsors it?');
    await pick(user, editorRegion(), 'Section', 's2');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Add this question' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toMatchObject({
      op: 'add',
      collection: 'question',
      item: { id: 's2.who-sponsors-it', sectionId: 's2', label: 'Who sponsors it?', type: 'shortText' },
    });
    expect(await within(nav()).findByRole('button', { name: /Who sponsors it/ })).toBeInTheDocument();
  });

  it('puts the single "Add a question" button under the Questions heading, before the first row', async () => {
    await openEditor(fake());
    const buttons = within(nav()).getAllByRole('button', { name: 'Add a question' });
    expect(buttons).toHaveLength(1);
    const first = within(nav()).getByRole('button', { name: /What kind of work/ });
    expect(buttons[0]!.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const heading = within(nav()).getByRole('heading', { name: 'Questions (9)' });
    expect(heading.compareDocumentPosition(buttons[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('after adding, says where the question went, selects and scrolls to it, keeps focus, and clears on another choice', async () => {
    const user = userEvent.setup();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await openEditor(fake());
    await user.click(within(nav()).getByRole('button', { name: 'Add a question' }));
    await user.type(within(editorRegion()).getByRole('textbox', { name: /^Question/ }), 'Who sponsors it?');
    await pick(user, editorRegion(), 'Section', 's2');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Add this question' }));
    await within(nav()).findByRole('button', { name: /Who sponsors it/ });
    await waitFor(() => expect(within(nav()).getByRole('button', { name: /Who sponsors it/ })).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(within(nav()).getByRole('status')).toHaveTextContent(/^Added “Who sponsors it\?” at the end of “Risk”\.$/));
    await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: 'nearest' }));
    expect(document.body).not.toBe(document.activeElement);
    await user.click(within(nav()).getByRole('button', { name: /What will it cost/ }));
    await waitFor(() => expect(within(nav()).getByRole('status')).toBeEmptyDOMElement());
  });

  it('duplicates a question next to the original', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What will it cost?');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toMatchObject({ op: 'add', collection: 'question', index: 2, item: { label: 'What will it cost? (copy)' } });
  });

  it('removing a question says what depends on it before confirming, and names it on the button', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await selectQuestion(user, 'What kind of work is it?');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Remove this question…' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/“Tell us more about the work” is shown only depending on this answer/)).toBeInTheDocument();
    expect(within(dialog).getByText(/It is on the page “Round 1”/)).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Remove “What kind of work is it?”' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toEqual({ op: 'remove', collection: 'question', id: 'q.kind' });
  });
});

describe('Editor: pages (views)', () => {
  it('reorders the questions of a page with buttons and with the position list, each as one typed operation', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await user.click(within(nav()).getByRole('button', { name: /^Round 1/ }));
    const region = editorRegion();
    await user.click(within(region).getByRole('button', { name: /Move “What is the project called\?” down/ }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toEqual({ op: 'viewReorderQuestions', viewId: 'v1', questionIds: ['q.cost', 'q.name', 'q.kind', 'q.tags'] });
    await user.selectOptions(within(region).getByRole('combobox', { name: /Position of “Which areas apply\?”/ }), '0');
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(fake().edits()[1]!.edit).toMatchObject({ op: 'viewReorderQuestions', viewId: 'v1', questionIds: ['q.tags', 'q.cost', 'q.name', 'q.kind'] });
  });

  it('changes the layout and takes a question off the page or adds one', async () => {
    const user = userEvent.setup();
    await openEditor(fake());
    await user.click(within(nav()).getByRole('button', { name: /^Round 2/ }));
    const region = editorRegion();
    await pick(user, region, 'How the page is laid out', 'paged');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toMatchObject({ op: 'update', collection: 'view', id: 'v2', set: { layout: { kind: 'paged' } } });
    await user.click(within(region).getByRole('button', { name: /Take “Anything else we should know\?” off this page/ }));
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(fake().edits()[1]!.edit).toEqual({ op: 'viewRemoveQuestion', viewId: 'v2', questionId: 'q.notes' });
    await pick(user, region, 'Add a question to this page', 'q.notes');
    await user.click(within(region).getByRole('button', { name: 'Add to this page' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(3));
    expect(fake().edits()[2]!.edit).toEqual({ op: 'viewAddQuestion', viewId: 'v2', questionId: 'q.notes' });
  });
});
