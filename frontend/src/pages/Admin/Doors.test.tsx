import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { chooseTab, editorRegion, installFakeAdmin, nav, navAgain, noContrast, openEditor, pick, railPanel } from '../../test/adminHarness.tsx';
import { seedDoors } from '../../test/doorsAdminFixture.ts';
import type { FakeAdminApi } from '../../test/fakeAdminApi.ts';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;

const open = async (f: FakeAdminApi, search = '') => {
  seedDoors(f);
  return openEditor(f, search);
};
const goDomain = async (user: User, label: string): Promise<void> => {
  await user.click(within(within(await navAgain()).getByRole('list', { name: label })).getAllByRole('button')[0]!);
};
const go = async (user: User, name: RegExp | string): Promise<void> => {
  await user.click(within(await navAgain()).getByRole('button', { name }));
};
const requirement = (id: string) => fake().draftOf().definition.doorRequirements!.find((r) => r.id === id)!;
const lastEdit = () => fake().edits().at(-1)!.edit;

describe('Doors: the area, the profile and contacts', () => {
  it('lists each IT domain with its requirements in the navigator, in plain words', async () => {
    await open(fake());
    const n = nav();
    expect(within(n).getByRole('heading', { name: 'IT domains (2)' })).toBeInTheDocument();
    expect(within(n).getByRole('list', { name: 'Security' })).toBeInTheDocument();
    for (const r of ['Security intake questions', 'Risk form', 'Vendor security workbook', 'Business case']) expect(within(n).getByRole('button', { name: new RegExp(`^${r}`) })).toBeInTheDocument();
    expect(within(n).queryByText(/door/i)).toBeNull();
  });

  it('an IT domain page shows guidance, "Contact not set yet", and its requirements with state in words', async () => {
    const user = userEvent.setup();
    await open(fake());
    await goDomain(user, 'Security');
    const region = editorRegion();
    expect(await within(region).findByRole('heading', { name: 'Security' })).toBeInTheDocument();
    expect(within(region).getByRole('textbox', { name: /Guidance for Security/ })).toHaveValue('What Security needs.');
    expect(within(region).getByText('Contact not set yet.')).toBeInTheDocument();
    const list = within(region).getByRole('list', { name: 'Requirements of Security' });
    expect(within(list).getAllByText('Switched off')).toHaveLength(3);
    expect(within(list).getByText(/Questions asked in the app · 5 not decided/)).toBeInTheDocument();
  });

  it('validates a contact inline and saves it only when valid (made-up address only)', async () => {
    const user = userEvent.setup();
    await open(fake());
    await goDomain(user, 'Security');
    const region = editorRegion();
    await user.click(within(region).getByRole('button', { name: 'Add a contact' }));
    await user.type(within(region).getByRole('textbox', { name: /name$/ }), 'Example Intake Desk');
    await user.type(within(region).getByRole('textbox', { name: /email$/ }), 'not-an-address');
    await user.tab();
    expect(await within(region).findByText('Enter an address like name@example.org.')).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
    const email = within(region).getByRole('textbox', { name: /email$/ });
    await user.clear(email);
    await user.type(email, 'door-contact@example.org');
    await user.tab();
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(lastEdit()).toEqual({ op: 'update', collection: 'doorProfile', id: 'd1', set: { contacts: [{ name: 'Example Intake Desk', email: 'door-contact@example.org' }] } });
    expect(within(region).queryByText('Contact not set yet.')).toBeNull();
  });

  it('an empty name is refused beside the box', async () => {
    const user = userEvent.setup();
    await open(fake());
    await goDomain(user, 'Security');
    const region = editorRegion();
    await user.click(within(region).getByRole('button', { name: 'Add a contact' }));
    await user.click(within(region).getByRole('textbox', { name: /name$/ }));
    await user.tab();
    expect(await within(region).findByText('Enter a name of 1 to 120 characters.')).toBeInTheDocument();
  });
});

describe('Doors: settings are never given a default', () => {
  it('every undecided setting says "Not decided" with its open-question number', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Risk form/);
    const region = editorRegion();
    const g = (name: string) => within(region).getByRole('group', { name });
    expect(within(g('When it is open')).getByText('Not decided (O-22, O-30)')).toBeInTheDocument();
    expect(within(g('Who does the work')).getByText('Not decided (O-19)')).toBeInTheDocument();
    expect(within(g('What it holds up')).getByText('Not decided (O-29)')).toBeInTheDocument();
    expect(within(g('What the request owner sees')).getByText('Not decided (O-31)')).toBeInTheDocument();
    await go(user, /^Vendor security workbook/);
    expect(within(editorRegion().querySelector('[aria-label="When it applies"]') as HTMLElement).getByText('Not decided (O-23)')).toBeInTheDocument();
    expect(within(editorRegion().querySelector('[aria-label="May it be recorded as kept outside the app"]') as HTMLElement).getByText('Not decided (O-23)')).toBeInTheDocument();
  });

  it('Switch on is disabled with the reason in words while any setting is undecided, and enabled once all are decided', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Security intake questions/);
    const region = editorRegion();
    const sw = within(region).getByRole('button', { name: 'Switch on' });
    expect(sw).toHaveAttribute('aria-disabled', 'true');
    expect(sw).toHaveAccessibleDescription(/It cannot be switched on yet\. Still to decide: Who does the work \(O-19\)/);
    await user.click(sw);
    expect(fake().edits()).toHaveLength(0);

    await user.click(within(region).getByRole('checkbox', { name: 'The business analyst' }));
    await user.click(within(region).getByRole('checkbox', { name: 'Draft' }));
    await user.click(within(region).getByRole('radio', { name: /No, it is for information only/ }));
    await user.click(within(region).getByRole('radio', { name: 'Always' }));
    await user.click(within(region).getByRole('radio', { name: 'Nothing' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(5));
    expect(requirement('d1.edw').settings).toEqual({ responsible: ['ba'], openIn: ['draft'], blocks: { signOff: false, transitionIds: [] }, appliesWhen: 'always', submitterSees: 'nothing' });
    const on = await within(editorRegion()).findByRole('button', { name: 'Switch on' });
    await waitFor(() => expect(on).not.toHaveAttribute('aria-disabled'));
    await user.click(on);
    await waitFor(() => expect(requirement('d1.edw').status).toBe('active'));
    expect(lastEdit()).toEqual({ op: 'update', collection: 'doorRequirement', id: 'd1.edw', set: { status: 'active' } });
    expect(within(editorRegion()).getByText('Switched on')).toBeInTheDocument();
  });

  it('a decided setting can be taken back to "not decided"', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Security intake questions/);
    await user.click(within(editorRegion()).getByRole('radio', { name: 'Nothing' }));
    await waitFor(() => expect(requirement('d1.edw').settings.submitterSees).toBe('nothing'));
    await user.click(await within(editorRegion()).findByRole('button', { name: 'Mark "What the request owner sees" as not decided' }));
    await waitFor(() => expect(requirement('d1.edw').settings.submitterSees).toBeNull());
  });
});

describe('Doors: pickers offer only what is valid', () => {
  it('a closing stage is not offered to questions, and a reviewer cannot work before reviews open', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Security intake questions/);
    const region = editorRegion();
    const done = within(region).getByRole('checkbox', { name: /Done \(not available: Questions and documents the app produces cannot be worked on/ });
    expect(done).toBeDisabled();
    await user.click(within(region).getByRole('checkbox', { name: "The IT domain's reviewer" }));
    expect(await within(region).findByRole('checkbox', { name: /Draft \(not available: The reviewer cannot see the request before reviews open/ })).toBeDisabled();
  });

  it('a form or a document may be open in a closing stage', async () => {
    await open(fake());
    const user = userEvent.setup();
    await go(user, /^Risk form/);
    expect(within(editorRegion()).getByRole('checkbox', { name: 'Done' })).toBeEnabled();
  });

  it('what it holds up offers only steps taken while or after it is open, and only once "when it is open" is decided', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Security intake questions/);
    const region = editorRegion();
    await user.click(within(region).getByRole('radio', { name: /Yes, until it is complete or waived/ }));
    expect(await within(region).findByText(/Decide "When it is open" first/)).toBeInTheDocument();
    expect(within(region).queryByRole('checkbox', { name: /The step/ })).toBeNull();
    await user.click(within(region).getByRole('checkbox', { name: 'In review' }));
    expect(await within(region).findByRole('checkbox', { name: 'The step "Approve"' })).toBeInTheDocument();
    expect(within(region).getByRole('checkbox', { name: 'The step "Send back"' })).toBeInTheDocument();
    expect(within(region).queryByRole('checkbox', { name: 'The step "Submit"' })).toBeNull();
  });

  it('the page of questions offers only IT domain pages, and a document requirement only existing kinds', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Security intake questions/);
    const views = within(editorRegion()).getByRole('combobox', { name: 'Page of questions' });
    expect([...views.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Choose a page', 'Security questions']);
    await go(user, /^Vendor security workbook/);
    const kinds = within(editorRegion()).getByRole('combobox', { name: 'Kind of document' });
    expect([...kinds.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Choose a kind of document', 'Example workbook file']);
  });
});

const field = (name: string | RegExp) => within(editorRegion()).getByRole('textbox', { name });

describe('Doors: an editor for each kind of requirement', () => {
  it('a form in another system: owner and help contacts, a link checked inline, statuses', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Risk form/);
    const region = editorRegion();
    expect(within(region).getByRole('group', { name: 'Form owner contact' })).toHaveTextContent('Contact not set yet.');
    expect(within(region).getByRole('group', { name: 'Form help contact' })).toHaveTextContent('Contact not set yet.');
    const link = field('Link to the form');
    await user.type(link, 'http://example.org/form');
    await user.tab();
    expect(await within(region).findByText('The link must start with https://.')).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
    await user.clear(link);
    await user.type(link, 'https://example.org/form');
    await user.tab();
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(lastEdit()).toEqual({ op: 'update', collection: 'doorRequirement', id: 'd1.irq', set: { formUrl: 'https://example.org/form' } });

    await user.click(within(region).getByRole('button', { name: 'Set a contact, Form owner contact' }));
    await user.type(within(region).getByRole('textbox', { name: 'Form owner contact: name' }), 'Example Form Owner');
    await user.type(within(region).getByRole('textbox', { name: 'Form owner contact: email' }), 'door-contact@example.org');
    await user.tab();
    await waitFor(() => expect(requirement('d1.irq')).toMatchObject({ ownerContact: { name: 'Example Form Owner', email: 'door-contact@example.org' } }));

    await user.click(within(region).getByRole('button', { name: 'Add a status' }));
    await waitFor(() => expect((requirement('d1.irq') as { statusOptions: unknown[] }).statusOptions).toHaveLength(3));
    expect(within(region).getByRole('textbox', { name: 'Status 3' })).toHaveValue('Status 3');
  });

  it('a produced document: the template section editor with source pickers that offer only what exists', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Business case/);
    const region = editorRegion();
    expect(within(region).getByRole('textbox', { name: 'Title of the document' })).toHaveValue('Business case for {title}');
    await user.click(within(region).getByRole('button', { name: 'Add a section' }));
    await waitFor(() => expect((requirement('d2.case') as { template: { sections: unknown[] } }).template.sections).toHaveLength(2));
    expect(within(region).getByText('This section has no sources yet. Add one, or remove the section.')).toBeInTheDocument();

    const add = within(region).getByRole('group', { name: 'Add a source to Section 2' });
    const questions = within(add).getByRole('combobox', { name: 'Question for Section 2' });
    expect([...questions.querySelectorAll('option')].map((o) => o.textContent)).toContain('What will it cost?');
    expect(within(add).getByRole('button', { name: 'Add this source to Section 2' })).toHaveAttribute('aria-disabled', 'true');
    await user.selectOptions(questions, 'q.cost');
    await user.click(within(add).getByRole('button', { name: 'Add this source to Section 2' }));
    await waitFor(() => expect((requirement('d2.case') as { template: { sections: { sources: unknown[] }[] } }).template.sections[1]!.sources).toEqual([{ answer: 'q.cost' }]));

    await user.selectOptions(within(add).getByRole('combobox', { name: 'Kind of source for Section 2' }), 'system');
    const detail = within(add).getByRole('combobox', { name: 'Detail for Section 2' });
    expect([...detail.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['The request reference', 'The request title', 'The request type', 'The date it was submitted', 'The list of attachments', 'The IT domains it was sent to']);
    await user.selectOptions(detail, 'attachments');
    await user.click(within(add).getByRole('button', { name: 'Add this source to Section 2' }));
    await waitFor(() => expect((requirement('d2.case') as { template: { sections: { sources: unknown[] }[] } }).template.sections[1]!.sources).toHaveLength(2));
  });

  it('a title with a placeholder other than {title} or {reference} is refused beside the box', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Business case/);
    const title = field('Title of the document');
    await user.clear(title);
    await user.type(title, 'Case {{nope}');
    await user.tab();
    expect(await within(editorRegion()).findByText('Only {title} and {reference} can go between braces.')).toBeInTheDocument();
    expect(fake().edits()).toHaveLength(0);
  });

  it('a required document: its kind, fewest files and "recorded elsewhere" decision', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Vendor security workbook/);
    const minFiles = field('Fewest files needed');
    await user.clear(minFiles);
    await user.type(minFiles, '0');
    await user.tab();
    expect(await within(editorRegion()).findByText('Enter a whole number from 1 to 10.')).toBeInTheDocument();
    await user.clear(minFiles);
    await user.type(minFiles, '2');
    await user.tab();
    await waitFor(() => expect(lastEdit()).toEqual({ op: 'update', collection: 'doorRequirement', id: 'd1.hecvat', set: { minFiles: 2 } }));
    await user.click(within(editorRegion()).getByRole('radio', { name: 'Yes' }));
    await waitFor(() => expect(requirement('d1.hecvat')).toMatchObject({ allowRecordedElsewhere: true }));
  });
});

describe('Doors: document kinds', () => {
  it('lists, adds and edits a kind; a kind in use cannot be removed, with the reason', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^All document kinds/);
    await user.type(within(editorRegion()).getByRole('textbox', { name: 'Name of the new kind of document' }), 'Example contract');
    await user.click(within(editorRegion()).getByRole('button', { name: 'Add a kind of document' }));
    await waitFor(() => expect(fake().draftOf().definition.documentKinds).toHaveLength(2));
    expect(fake().draftOf().definition.documentKinds![1]).toMatchObject({ id: 'example-contract', label: 'Example contract', acceptedExtensions: ['pdf'], templateUrl: null, extractor: 'none', contact: null });
    const region = await screen.findByRole('region', { name: 'Editor' });
    expect(await within(region).findByRole('heading', { name: 'Example contract' })).toBeInTheDocument();
    await user.click(within(region).getByRole('checkbox', { name: 'DOCX' }));
    await waitFor(() => expect(lastEdit()).toEqual({ op: 'update', collection: 'documentKind', id: 'example-contract', set: { acceptedExtensions: ['pdf', 'docx'] } }));
    const url = within(region).getByRole('textbox', { name: 'Link to a blank copy' });
    await user.type(url, 'ftp://x');
    await user.tab();
    expect(await within(region).findByText('The link must start with https:// or /templates/.')).toBeInTheDocument();
    expect(within(region).getByText('Contact not set yet.')).toBeInTheDocument();

    await go(user, /^Example workbook file/);
    const remove = within(editorRegion()).getByRole('button', { name: 'Remove this kind of document' });
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(remove).toHaveAccessibleDescription(/It is used by a requirement/);
    expect(within(editorRegion()).getByText('Vendor security workbook')).toBeInTheDocument();
  });
});

describe('Doors: import from the library', () => {
  it('imports as an IT domain requirement, says what arrived, and will not import the same item twice', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Import from library/);
    const list = within(editorRegion()).getByRole('list', { name: 'Library items' });
    const item = within(list).getByRole('listitem', { name: 'EDW intake questions' });
    expect(within(item).getByRole('radio', { name: /As an IT domain’s requirement/ })).toBeChecked();
    await user.click(within(item).getByRole('button', { name: 'Import EDW intake questions' }));
    expect(await within(editorRegion()).findByText(/Imported “EDW intake questions”.*switched off and every setting is not decided/)).toBeInTheDocument();
    const call = fake().calls.find((c) => /import-library$/.test(c.path))!;
    expect(call.body).toEqual({ itemId: 'edw-intake', target: { kind: 'door' } });
    const imported = fake().draftOf().definition.doorRequirements!.find((r) => r.id === 'data.edwIntake')!;
    expect(imported.status).toBe('inactive');
    expect(Object.values(imported.settings)).toEqual([null, null, null, null, null]);
    const again = within(editorRegion()).getByRole('listitem', { name: 'EDW intake questions' });
    expect(within(again).getByText('Already in the draft')).toBeInTheDocument();
    expect(within(again).getByRole('button', { name: 'Import EDW intake questions' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(again).getByText('It is already in the draft.')).toBeInTheDocument();
  });

  it('can put the questions into one of the request’s own pages instead; only existing pages are offered', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Import from library/);
    const item = within(editorRegion()).getByRole('listitem', { name: 'Lean Business Case questions' });
    await user.click(within(item).getByRole('radio', { name: /Into a page of the request/ }));
    const pages = within(item).getByRole('combobox', { name: 'Page for “Lean Business Case questions”' });
    expect([...pages.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Round 1', 'Round 2']);
    await user.selectOptions(pages, 'v2');
    await user.click(within(item).getByRole('button', { name: 'Import Lean Business Case questions' }));
    await waitFor(() => expect(fake().calls.some((c) => /import-library$/.test(c.path))).toBe(true));
    expect(fake().calls.find((c) => /import-library$/.test(c.path))!.body).toEqual({ itemId: 'lbc-fields', target: { kind: 'view', viewId: 'v2' } });
    const def = fake().draftOf().definition;
    expect(def.views.find((v) => v.id === 'v2')!.questionIds.some((id) => def.questions.find((q) => q.id === id)?.scope === 'request' && id.startsWith('lbc'))).toBe(true);
  });

  it('an item with no questions to list says it can only be a requirement', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Import from library/);
    const item = within(editorRegion()).getByRole('listitem', { name: 'IT domain profiles' });
    expect(within(item).getByText(/no questions to list on a page of the request/)).toBeInTheDocument();
    expect(within(item).queryByRole('radio')).toBeNull();
  });
});

describe('Doors: new items start off, and checks sit beside the item', () => {
  it('a new requirement is switched off with every setting undecided, and cannot be switched on', async () => {
    const user = userEvent.setup();
    await open(fake());
    await goDomain(user, 'Security');
    const region = editorRegion();
    const add = within(region).getByRole('group', { name: 'Add a requirement to Security' });
    await user.selectOptions(within(add).getByRole('combobox', { name: 'Kind' }), 'questions');
    expect(within(add).getByText(/No page of this IT domain’s own questions is free/)).toBeInTheDocument();
    expect(within(add).getByRole('button', { name: 'Add requirement' })).toHaveAttribute('aria-disabled', 'true');
    await user.selectOptions(within(add).getByRole('combobox', { name: 'Kind' }), 'producedDocument');
    await user.click(within(add).getByRole('button', { name: 'Add requirement' }));
    expect(await within(add).findByRole('alert')).toHaveTextContent('Name the requirement.');
    await user.type(within(add).getByRole('textbox', { name: 'Name of the requirement' }), 'Example summary');
    await user.type(within(add).getByRole('textbox', { name: /Why this IT domain needs it/ }), 'Because the example needs it.');
    await user.click(within(add).getByRole('button', { name: 'Add requirement' }));
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(lastEdit()).toMatchObject({ op: 'add', collection: 'doorRequirement', item: { id: 'd1.example-summary', status: 'inactive', kind: 'producedDocument', domain: 'd1', contact: null, settings: { responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null } } });
    const editor = await screen.findByRole('heading', { name: 'Example summary', level: 2 });
    expect(editor).toBeInTheDocument();
    expect(within(editorRegion()).getByRole('button', { name: 'Switch on' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(editorRegion()).getByText('Switched off')).toBeInTheDocument();
  });

  it('a lint message shows beside the item, in the IT domain summary and in Checks, and the page passes axe', async () => {
    const user = userEvent.setup();
    const { container } = await open(fake());
    await go(user, /^Risk form/);
    const done = within(editorRegion()).getByRole('checkbox', { name: 'Done means the form is complete' });
    await user.click(done);
    await waitFor(() => expect(requirement('d1.irq')).toMatchObject({ completeStatusIds: [] }));
    const mine = await within(editorRegion()).findByRole('list', { name: 'Checks for “Risk form”' });
    expect(mine).toHaveTextContent('Error: "Risk form" does not say which status means the form is complete.');
    await chooseTab(user, 'Checks');
    expect(await within(railPanel('Checks')).findByText(/does not say which status means the form is complete/)).toBeInTheDocument();
    expect(railPanel('Checks')).toHaveTextContent('IT domain requirement “d1.irq”');
    expect(railPanel('Checks')).not.toHaveTextContent(/Door requirement/i);
    await goDomain(user, 'Security');
    expect(within(editorRegion()).getByRole('list', { name: 'Checks for Risk form' })).toHaveTextContent('Error:');
    expect(within(editorRegion()).getByText(/1 problem found in what Security needs/)).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('a requirement the request owner shares with staff, but may not read, shows the plain-language problem beside the item and in Checks', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Security intake questions/);
    const region = editorRegion();
    await user.click(within(region).getByRole('checkbox', { name: 'The business analyst' }));
    await user.click(within(region).getByRole('checkbox', { name: 'The request owner' }));
    await user.click(within(region).getByRole('checkbox', { name: 'Draft' }));
    await user.click(within(region).getByRole('radio', { name: /No, it is for information only/ }));
    await user.click(within(region).getByRole('radio', { name: 'Always' }));
    await user.click(within(region).getByRole('radio', { name: 'Nothing' }));
    await waitFor(() => expect(requirement('d1.edw').settings).toMatchObject({ responsible: ['ba', 'submitter'], submitterSees: 'nothing' }));
    await user.click(await within(editorRegion()).findByRole('button', { name: 'Switch on' }));
    await waitFor(() => expect(requirement('d1.edw').status).toBe('active'));
    const mine = await within(editorRegion()).findByRole('list', { name: 'Checks for “Security intake questions”' });
    expect(mine).toHaveTextContent(/Error: .*Set "What the request owner sees" to status and content/);
    expect(mine).not.toHaveTextContent(/door/i);
    await user.click(within(editorRegion()).getByRole('radio', { name: /What is done, and its content/ }));
    await waitFor(() => expect(requirement('d1.edw').settings.submitterSees).toBe('statusAndContent'));
    await waitFor(() => expect(editorRegion()).not.toHaveTextContent(/shared at once/));
  });

  it('every IT-domain screen passes axe', async () => {
    const user = userEvent.setup();
    const { container } = await open(fake());
    for (const name of [/^Security intake questions/, /^Risk form/, /^Vendor security workbook/, /^Business case/, /^All document kinds/, /^Example workbook file/, /^Import from library/]) {
      await go(user, name);
      expect(await axe(container, noContrast)).toHaveNoViolations();
    }
  });
});

describe('Doors: undo works for IT-domain items', () => {
  it('a changed requirement is listed under Changes with "Undo this change", which puts it back as published', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Security intake questions/);
    const label = field('Name of the requirement');
    await user.clear(label);
    await user.type(label, 'Renamed example');
    await user.tab();
    await waitFor(() => expect(requirement('d1.edw').label).toBe('Renamed example'));
    await chooseTab(user, 'Changes');
    const panel = railPanel('Changes');
    expect(await within(panel).findByRole('heading', { name: 'Changed (1)' })).toBeInTheDocument();
    expect(within(panel).getByText('Changed the name of the requirement “Renamed example”')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish…' })).not.toHaveAttribute('aria-disabled');
    await user.click(within(panel).getByRole('button', { name: 'Undo this change, Renamed example' }));
    await waitFor(() => expect(requirement('d1.edw').label).toBe('Security intake questions'));
    expect(lastEdit()).toEqual({ op: 'update', collection: 'doorRequirement', id: 'd1.edw', set: { label: 'Security intake questions' } });
    await waitFor(() => expect(within(railPanel('Changes')).queryByRole('heading', { name: /Changed/ })).toBeNull());
  });

  it('a removed requirement and a changed document kind and profile can be put back', async () => {
    const user = userEvent.setup();
    await open(fake());
    await go(user, /^Business case/);
    await user.click(within(editorRegion()).getByRole('button', { name: 'Remove this requirement…' }));
    await user.click(await screen.findByRole('button', { name: 'Remove “Business case”' }));
    await waitFor(() => expect(fake().draftOf().definition.doorRequirements).toHaveLength(3));
    await goDomain(user, 'Security');
    const guidance = within(editorRegion()).getByRole('textbox', { name: /Guidance for Security/ });
    await user.type(guidance, ' More.');
    await user.tab();
    await waitFor(() => expect(fake().draftOf().definition.doorProfiles![0]!.guidance).toBe('What Security needs. More.'));
    await chooseTab(user, 'Changes');
    const panel = railPanel('Changes');
    expect(within(panel).getByText('Removed the requirement “Business case”')).toBeInTheDocument();
    expect(within(panel).getByText('Changed the guidance of the guidance and contacts “Guidance and contacts of Security”')).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Undo this change, Business case' }));
    await waitFor(() => expect(fake().draftOf().definition.doorRequirements).toHaveLength(4));
    expect(fake().draftOf().definition.doorRequirements![3]!.id).toBe('d2.case');
    await user.click(within(railPanel('Changes')).getByRole('button', { name: 'Undo this change, Guidance and contacts of Security' }));
    await waitFor(() => expect(fake().draftOf().definition.doorProfiles![0]!.guidance).toBe('What Security needs.'));
  });
});

describe('Question editor: table columns, scope and AI-excluded', () => {
  const pickQuestion = async (user: User, label: string) => user.click(within(nav()).getByRole('button', { name: new RegExp(`^${label}`) }));

  it('turning a question into a table gives it a column and a row limit, which can then be edited', async () => {
    const user = userEvent.setup();
    await open(fake());
    await pickQuestion(user, 'How many people will use it?');
    await pick(user, editorRegion(), 'Answer type', 'table');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(lastEdit()).toMatchObject({ op: 'update', collection: 'question', id: 'q.size', set: { type: 'table', columns: [{ label: 'Column 1', type: 'shortText' }], constraints: { maxRows: 10 } } });
    const region = editorRegion();
    const cols = await within(region).findByRole('group', { name: 'Columns of the table' });
    expect(within(cols).getByText('1 of 6 columns. A table needs at least one.')).toBeInTheDocument();
    expect(within(cols).getByRole('button', { name: /^Remove column 1/ })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(cols).getByRole('button', { name: 'Add a column' }));
    await waitFor(() => expect(fake().draftOf().definition.questions.find((q) => q.id === 'q.size')!.columns).toHaveLength(2));
    const second = within(cols).getByRole('textbox', { name: 'Column 2' });
    await user.clear(second);
    await user.type(second, 'Measurement target');
    await user.tab();
    await pick(user, cols, 'Answer in column 2', 'number');
    await waitFor(() => expect(fake().draftOf().definition.questions.find((q) => q.id === 'q.size')!.columns![1]).toMatchObject({ label: 'Measurement target', type: 'number' }));
    const rows = within(cols).getByRole('textbox', { name: 'Most rows a person may add' });
    await user.clear(rows);
    await user.type(rows, '25');
    await user.tab();
    expect(await within(cols).findByText('Enter a whole number from 1 to 20.')).toBeInTheDocument();
    await user.clear(rows);
    await user.type(rows, '8');
    await user.tab();
    await waitFor(() => expect(fake().draftOf().definition.questions.find((q) => q.id === 'q.size')!.constraints?.maxRows).toBe(8));
    for (let i = 0; i < 4; i += 1) await user.click(within(cols).getByRole('button', { name: 'Add a column' }));
    await waitFor(() => expect(within(cols).getByText('6 of 6 columns. That is the most.')).toBeInTheDocument());
    expect(within(cols).getByRole('button', { name: 'Add a column' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('a table can change to another type: its columns and row limit go with it', async () => {
    const user = userEvent.setup();
    await open(fake());
    await pickQuestion(user, 'How many people will use it?');
    await pick(user, editorRegion(), 'Answer type', 'table');
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    await pick(user, editorRegion(), 'Answer type', 'number');
    await waitFor(() => expect(fake().edits()).toHaveLength(2));
    expect(lastEdit()).toEqual({ op: 'update', collection: 'question', id: 'q.size', set: { type: 'number' }, clear: ['columns', 'constraints'] });
    const q = fake().draftOf().definition.questions.find((x) => x.id === 'q.size')!;
    expect(q.type).toBe('number');
    expect(q.columns).toBeUndefined();
    expect(q.constraints?.maxRows).toBeUndefined();
    expect(within(editorRegion()).queryByRole('alert')).toBeNull();
    expect(within(editorRegion()).queryByText(/keeps its columns/)).toBeNull();
  });

  it('scope and "AI must never read the answer" are set from the question editor', async () => {
    const user = userEvent.setup();
    await open(fake());
    await pickQuestion(user, 'Anything else we should know?');
    await pick(user, editorRegion(), 'Where is it answered?', 'door');
    await waitFor(() => expect(lastEdit()).toEqual({ op: 'update', collection: 'question', id: 'q.notes', set: { scope: 'door' } }));
    const box = within(editorRegion()).getByRole('checkbox', { name: 'AI must never read the answer' });
    expect(box).not.toBeChecked();
    await user.click(box);
    await waitFor(() => expect(lastEdit()).toEqual({ op: 'update', collection: 'question', id: 'q.notes', set: { aiExcluded: true } }));
    const on = await within(editorRegion()).findByRole('checkbox', { name: 'AI must never read the answer' });
    await waitFor(() => expect(on).toBeChecked());
    expect(on).not.toBeDisabled();
    expect(within(editorRegion()).queryByText(/cannot be switched off/)).toBeNull();
    await user.click(on);
    await waitFor(() => expect(lastEdit()).toEqual({ op: 'update', collection: 'question', id: 'q.notes', set: {}, clear: ['aiExcluded'] }));
    await waitFor(() => expect(within(editorRegion()).getByRole('checkbox', { name: 'AI must never read the answer' })).not.toBeChecked());
    expect(fake().draftOf().definition.questions.find((x) => x.id === 'q.notes')!.aiExcluded).toBeUndefined();
    await pick(user, editorRegion(), 'Where is it answered?', 'request');
    await waitFor(() => expect(lastEdit()).toEqual({ op: 'update', collection: 'question', id: 'q.notes', set: {}, clear: ['scope'] }));
    expect(fake().draftOf().definition.questions.find((x) => x.id === 'q.notes')!.scope).toBeUndefined();
  });
});
