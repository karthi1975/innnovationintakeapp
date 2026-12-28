/** The admin sponsors screen (ARCH-approved-sponsors 3.9): every text and state, against the fake sponsor API. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeSponsorAdminApi, sponsorRow } from '../../test/fakeSponsorAdminApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
let fake: FakeSponsorAdminApi;
beforeEach(() => {
  fake = new FakeSponsorAdminApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'ada-park' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async () => {
  const app = renderApp('/admin/sponsors');
  await screen.findByRole('list', { name: 'Approved sponsors' });
  return app;
};
const form = (name: string) => screen.getByRole('region', { name });
const status = () => screen.getAllByRole('status')[0]!;
const fill = async (user: ReturnType<typeof userEvent.setup>, region: HTMLElement, values: { name?: string; email?: string; department?: string; title?: string }) => {
  const set = async (label: string, v: string | undefined) => {
    if (v === undefined) return;
    const box = within(region).getByRole('textbox', { name: label });
    await user.clear(box);
    if (v !== '') await user.type(box, v);
  };
  await set('Name', values.name);
  await set('Work email', values.email);
  await set('Department', values.department);
  await set('Title', values.title);
};

describe('Sponsors: access', () => {
  it('shows the plain page to someone who is not an administrator and reads no sponsor', async () => {
    fake.asSubmitter();
    renderApp('/admin/sponsors');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Approved sponsors' })).toBeNull();
    expect(fake.calls.some((c) => c.path.startsWith('/admin/'))).toBe(false);
  });
});

describe('Sponsors: the list', () => {
  it('shows the title, the intro and one primary action', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Approved sponsors' })).toBeInTheDocument();
    expect(
      screen.getByText('Submitters choose their sponsor from this list. Only active sponsors can be chosen. Inactive sponsors stay on requests that already name them.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a sponsor' })).toHaveAttribute('data-variant', 'primary');
    expect(document.title).toContain('Approved sponsors');
  });

  it('has a line per sponsor with status in words, the sample badge and who changed it', async () => {
    await open();
    const list = screen.getByRole('list', { name: 'Approved sponsors' });
    const line = (name: string) => within(list).getByText(name, { selector: 'p, p *' }).closest('li') as HTMLElement;
    const row = line('Quinn Example');
    expect(within(row).getByText('Director')).toBeInTheDocument();
    expect(within(row).getByText('Imaging')).toBeInTheDocument();
    expect(within(row).getByText('sp1@example.org')).toBeInTheDocument();
    expect(within(row).getByText('Active')).toBeInTheDocument();
    expect(within(row).getByText(/March 2, 2026 by Ada Park/)).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Edit Quinn Example' })).toBeInTheDocument();
    expect(within(line('Robin Sample')).getByText('Inactive')).toBeInTheDocument();
    expect(within(line('Sam Demo')).getByTitle('Made-up sample data for local testing.')).toHaveTextContent('Sample');
    expect(within(row).queryByText('Sample')).toBeNull();
  });

  it('says what to do when there are no sponsors at all', async () => {
    fake.sponsors = [];
    renderApp('/admin/sponsors');
    expect(await screen.findByText('No sponsors yet. Nobody can send a request until one is added.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Approved sponsors' })).toBeNull();
  });

  it('lays the find box (label above it) and the Show choice (beside it) in one wrapping row', async () => {
    await open();
    const box = screen.getByRole('textbox', { name: 'Find a sponsor' });
    const label = screen.getByText('Find a sponsor', { selector: 'label' });
    expect(label).toHaveAttribute('for', box.id);
    const show = screen.getByRole('radiogroup', { name: 'Show' });
    expect(getComputedStyle(show).flexDirection).toBe('row');
    const row = label.closest('div')?.parentElement as HTMLElement;
    expect(getComputedStyle(row).flexWrap).toBe('wrap');
    expect(getComputedStyle(row).alignItems).toBe('flex-end');
  });

  it('finds by text and by status, and says why nothing is shown', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(screen.getByRole('textbox', { name: 'Find a sponsor' }), 'pharmacy');
    const table = screen.getByRole('list', { name: 'Approved sponsors' });
    expect(within(table).queryByText('Quinn Example')).toBeNull();
    expect(within(table).getByText('Robin Sample')).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'Find a sponsor' }));
    await user.type(screen.getByRole('textbox', { name: 'Find a sponsor' }), 'zzz');
    expect(screen.getByText('No sponsors match “zzz”.')).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'Find a sponsor' }));
    const show = screen.getByRole('radiogroup', { name: 'Show' });
    expect(within(show).getByRole('radio', { name: 'All' })).toBeChecked();
    await user.click(within(show).getByRole('radio', { name: 'Inactive' }));
    expect(screen.queryByText('Quinn Example')).toBeNull();
    expect(screen.getByText('Robin Sample')).toBeInTheDocument();
  });

  it('finds a name with letters that are not on every keyboard, typed with plain ones (QA-known-problems 11)', async () => {
    const user = userEvent.setup();
    fake.sponsors.push(sponsorRow('sp9', 'Łukasz Wójcik'));
    await open();
    for (const typed of ['Lukasz', 'Luk', 'wojcik']) {
      await user.clear(screen.getByRole('textbox', { name: 'Find a sponsor' }));
      await user.type(screen.getByRole('textbox', { name: 'Find a sponsor' }), typed);
      expect(within(screen.getByRole('list', { name: 'Approved sponsors' })).getByText('Łukasz Wójcik')).toBeInTheDocument();
      expect(screen.queryByText('Quinn Example')).toBeNull();
    }
  });

  it('says "No inactive sponsors." and "No active sponsors."', async () => {
    const user = userEvent.setup();
    fake.sponsors = [sponsorRow('sp1', 'Quinn Example')];
    await open();
    await user.click(screen.getByRole('radio', { name: 'Inactive' }));
    expect(screen.getByText('No inactive sponsors.')).toBeInTheDocument();
  });

  it('says "No active sponsors." when every sponsor is inactive', async () => {
    const user = userEvent.setup();
    fake.sponsors = [sponsorRow('sp1', 'Quinn Example', { active: false })];
    await open();
    await user.click(screen.getByRole('radio', { name: 'Active' }));
    expect(screen.getByText('No active sponsors.')).toBeInTheDocument();
  });

  it('shows a plain error with a retry when the list cannot be read', async () => {
    const user = userEvent.setup();
    fake.failList = true;
    renderApp('/admin/sponsors');
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('We could not load the sponsors.')).toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Approved sponsors' })).toBeInTheDocument();
  });
});

describe('Sponsors: add', () => {
  it('opens the form, hides the primary action, and cancels without a write', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Add a sponsor' }));
    const f = form('Add a sponsor');
    expect(within(f).getByText('Each sponsor needs a different email.')).toBeInTheDocument();
    expect(within(f).getByRole('radiogroup', { name: 'Status' })).toBeInTheDocument();
    expect(within(f).getByRole('radio', { name: 'Active: submitters can choose this sponsor' })).toBeChecked();
    expect(within(f).getByRole('radio', { name: 'Inactive: stays on requests that already name this sponsor, but cannot be chosen' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: 'Add a sponsor' })).toBeNull();
    expect(within(f).getByRole('button', { name: 'Save sponsor' })).toHaveAttribute('data-variant', 'primary');
    expect(within(f).queryByText(/^Changes to/)).toBeNull();
    await user.click(within(f).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('region', { name: 'Add a sponsor' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add a sponsor' })).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);
  });

  it('refuses empty and over-long values beside the box, writes nothing, and moves focus to the first one', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Add a sponsor' }));
    const f = form('Add a sponsor');
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    expect(within(f).getByText("Enter the sponsor's name.")).toBeInTheDocument();
    expect(within(f).getByText('Enter a work email, for example name@example.org.')).toBeInTheDocument();
    expect(within(f).getByText('Enter the department.')).toBeInTheDocument();
    expect(within(f).getByText('Enter the title.')).toBeInTheDocument();
    expect(within(f).getByRole('textbox', { name: 'Name' })).toHaveFocus();
    await fill(user, f, { name: 'x'.repeat(121), email: 'not-an-address', department: 'D', title: 'y'.repeat(121) });
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    expect(within(f).getAllByText('Use 120 characters or fewer.')).toHaveLength(2);
    expect(within(f).getByText('Enter a work email, for example name@example.org.')).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);
  });

  it('saves, closes the form, says "‹name› added." politely and shows the new row', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Add a sponsor' }));
    const f = form('Add a sponsor');
    await fill(user, f, { name: '  Jules Placeholder ', email: 'jules@example.org', department: 'Cardiology', title: 'Chief' });
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    await waitFor(() => expect(status()).toHaveTextContent('Jules Placeholder added.'));
    expect(status()).toHaveAttribute('aria-live', 'polite');
    expect(fake.writes()).toEqual([
      { method: 'POST', path: '/admin/sponsors', body: { name: 'Jules Placeholder', email: 'jules@example.org', department: 'Cardiology', title: 'Chief', active: true } },
    ]);
    expect(screen.queryByRole('region', { name: 'Add a sponsor' })).toBeNull();
    expect(await screen.findByRole('button', { name: 'Edit Jules Placeholder' })).toBeInTheDocument();
  });

  it('shows a duplicate email beside the Work email box, names the other sponsor and keeps what was typed', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Add a sponsor' }));
    const f = form('Add a sponsor');
    await fill(user, f, { name: 'Jules Placeholder', email: 'sp1@example.org', department: 'Cardiology', title: 'Chief' });
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    expect(await within(f).findByText('sp1@example.org is already used by Quinn Example. Each sponsor needs a different email.')).toBeInTheDocument();
    expect(within(f).getByRole('textbox', { name: 'Work email' })).toHaveAccessibleDescription(/is already used by Quinn Example/);
    expect(within(f).getByRole('textbox', { name: 'Work email' })).toHaveFocus();
    expect(within(f).getByRole('textbox', { name: 'Name' })).toHaveValue('Jules Placeholder');
    expect(fake.sponsors).toHaveLength(3);
  });

  it('a server fault says it could not tell (it may have been saved) and keeps the form', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Add a sponsor' }));
    const f = form('Add a sponsor');
    await fill(user, f, { name: 'Jules Placeholder', email: 'jules@example.org', department: 'Cardiology', title: 'Chief' });
    fake.failWrite = true;
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    const alert = await within(f).findByRole('alert');
    expect(alert).toHaveTextContent('We could not tell whether it was done.');
    expect(screen.queryByText('The sponsor was not saved.')).toBeNull();
    expect(within(f).getByRole('textbox', { name: 'Name' })).toHaveValue('Jules Placeholder');
  });
});

describe('Sponsors: edit, status and history', () => {
  it('opens "Edit ‹name›" filled in, saves with the version and says "‹name› saved."', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Edit Quinn Example' }));
    const f = form('Edit Quinn Example');
    expect(within(f).getByRole('textbox', { name: 'Name' })).toHaveValue('Quinn Example');
    expect(within(f).getByRole('textbox', { name: 'Work email' })).toHaveValue('sp1@example.org');
    expect(within(f).getByRole('radio', { name: /^Active:/ })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Add a sponsor' })).toBeNull();
    await fill(user, f, { title: 'Senior Director' });
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    await waitFor(() => expect(status()).toHaveTextContent('Quinn Example saved.'));
    expect(fake.writes()[0]).toMatchObject({ method: 'PUT', path: '/admin/sponsors/sp1', body: { title: 'Senior Director', expectedVersion: 1, active: true } });
    expect(await screen.findByText('Senior Director')).toBeInTheDocument();
  });

  it('says what making a sponsor inactive does, and "active again" for the way back', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Edit Quinn Example' }));
    await user.click(within(form('Edit Quinn Example')).getByRole('radio', { name: /^Inactive:/ }));
    await user.click(within(form('Edit Quinn Example')).getByRole('button', { name: 'Save sponsor' }));
    await waitFor(() => expect(status()).toHaveTextContent('Quinn Example is now inactive. Drafts that name them cannot be sent until another sponsor is chosen.'));
    expect(fake.writes()[0]).toMatchObject({ body: { active: false } });
    await user.click(await screen.findByRole('button', { name: 'Edit Robin Sample' }));
    await user.click(within(form('Edit Robin Sample')).getByRole('radio', { name: /^Active:/ }));
    await user.click(within(form('Edit Robin Sample')).getByRole('button', { name: 'Save sponsor' }));
    await waitFor(() => expect(status()).toHaveTextContent('Robin Sample is active again.'));
  });

  // Changed claim (on purpose): after a conflict the typed words STAY, theirs is shown beside them, and saving again is the
  // clear choice to replace it. Before, the form was rebuilt with their version, the words were lost, and the bar said
  // "Their version is shown now. Make your change again."
  it('shows the conflict bar, keeps the typed words with their version beside them, and saving again replaces it', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Edit Quinn Example' }));
    fake.changedElsewhere('sp1', { title: 'Their Title', department: 'Their Department' });
    await fill(user, form('Edit Quinn Example'), { department: 'My Department' });
    await user.click(within(form('Edit Quinn Example')).getByRole('button', { name: 'Save sponsor' }));
    expect(await screen.findByText('Someone else changed this sponsor since you opened it.')).toBeInTheDocument();
    expect(screen.getByText('Their version is shown beside your words, which are kept. Save sponsor replaces theirs with yours.')).toBeInTheDocument();
    const f = form('Edit Quinn Example');
    await waitFor(() => expect(within(f).getByRole('textbox', { name: 'Title' })).toHaveValue('Their Title'));
    expect(within(f).getByRole('textbox', { name: 'Department' })).toHaveValue('My Department');
    expect(await within(f).findByText(/Someone else changed this to “Their Department” while you were typing/)).toBeInTheDocument();
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    await waitFor(() => expect(status()).toHaveTextContent('Quinn Example saved.'));
    expect(screen.queryByText('Someone else changed this sponsor since you opened it.')).toBeNull();
    expect(fake.writes().at(-1)).toMatchObject({ body: { expectedVersion: 2, department: 'My Department', title: 'Their Title' } });
  });

  it('loads the history only when the disclosure is opened, and words every kind', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Edit Robin Sample' }));
    const f = form('Edit Robin Sample');
    expect(fake.calls.some((c) => c.path.endsWith('/history'))).toBe(false);
    await user.click(within(f).getByText('Changes to Robin Sample'));
    expect(await within(f).findByText('Added by Ada Park, March 1, 2026')).toBeInTheDocument();
    expect(within(f).getByText('Changed title, department by Blake Admin, March 2, 2026')).toBeInTheDocument();
    expect(within(f).getByText('Made inactive by Ada Park, March 2, 2026')).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.path.endsWith('/history'))).toHaveLength(1);
  });

  it('words "Made active again"', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Edit Robin Sample' }));
    await user.click(within(form('Edit Robin Sample')).getByRole('radio', { name: /^Active:/ }));
    await user.click(within(form('Edit Robin Sample')).getByRole('button', { name: 'Save sponsor' }));
    await waitFor(() => expect(status()).toHaveTextContent('Robin Sample is active again.'));
    await user.click(screen.getByRole('button', { name: 'Edit Robin Sample' }));
    await user.click(within(form('Edit Robin Sample')).getByText('Changes to Robin Sample'));
    expect(await within(form('Edit Robin Sample')).findByText(/^Made active again by Ada Park, /)).toBeInTheDocument();
  });
});

describe('Sponsors: who submitters contact', () => {
  const panel = () => screen.getByRole('region', { name: 'Who submitters contact to add a sponsor' });

  it('says when no contact is set and cannot remove what is not there (reason described)', async () => {
    await open();
    expect(within(panel()).getByText('Not set. Submitters are told to contact the intake team, with no name or email.')).toBeInTheDocument();
    expect(within(panel()).getByText('For example, Intake team')).toBeInTheDocument();
    const remove = within(panel()).getByRole('button', { name: 'Remove contact' });
    expect(remove).toHaveAttribute('aria-disabled', 'true');
    expect(remove).toHaveAccessibleDescription(/no contact/i);
  });

  it('marks the contact name and email as required, as the sponsor form does', async () => {
    await open();
    expect(within(panel()).getByRole('textbox', { name: /^Name or team/ })).toBeRequired();
    expect(within(panel()).getByRole('textbox', { name: /^Email/ })).toBeRequired();
  });

  it('refuses an empty name and email beside the boxes', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(within(panel()).getByRole('button', { name: 'Save contact' }));
    expect(within(panel()).getByText('Enter a name or team.')).toBeInTheDocument();
    expect(within(panel()).getByText('Enter an email address, for example intake@example.org.')).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);
  });

  it('saves the contact, then removes it, with the version each time', async () => {
    const user = userEvent.setup();
    await open();
    await user.type(within(panel()).getByRole('textbox', { name: 'Name or team' }), 'Intake team');
    await user.type(within(panel()).getByRole('textbox', { name: 'Email' }), 'intake@example.org');
    await user.click(within(panel()).getByRole('button', { name: 'Save contact' }));
    await waitFor(() => expect(within(panel()).getByRole('status')).toHaveTextContent('Contact saved.'));
    expect(fake.writes()[0]).toEqual({
      method: 'PUT',
      path: '/admin/settings/intake-contact',
      body: { contact: { name: 'Intake team', email: 'intake@example.org' }, expectedVersion: 0 },
    });
    expect(within(panel()).queryByText(/^Not set\./)).toBeNull();
    expect(within(panel()).getByRole('textbox', { name: 'Name or team' })).toHaveValue('Intake team');
    await user.click(within(panel()).getByRole('button', { name: 'Remove contact' }));
    await waitFor(() => expect(within(panel()).getByRole('status')).toHaveTextContent('Contact removed.'));
    expect(fake.writes()[1]).toMatchObject({ body: { contact: null, expectedVersion: 1 } });
    expect(within(panel()).getByText(/^Not set\./)).toBeInTheDocument();
    expect(within(panel()).getByRole('textbox', { name: 'Name or team' })).toHaveValue('');
  });

  it('shows the saved contact when the screen opens', async () => {
    fake.contact = { name: 'Intake team', email: 'intake@example.org' };
    fake.contactVersion = 2;
    await open();
    await waitFor(() => expect(within(panel()).getByRole('textbox', { name: 'Email' })).toHaveValue('intake@example.org'));
    expect(within(panel()).getByRole('button', { name: 'Remove contact' })).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Sponsors: accessibility', () => {
  it('has no axe violations in the list, the open form with its errors and history, and the contact panel', async () => {
    const user = userEvent.setup();
    const { container } = await open();
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Edit Robin Sample' }));
    await user.click(within(form('Edit Robin Sample')).getByText('Changes to Robin Sample'));
    await within(form('Edit Robin Sample')).findByText(/^Added by/);
    await user.clear(within(form('Edit Robin Sample')).getByRole('textbox', { name: 'Name' }));
    await user.click(within(form('Edit Robin Sample')).getByRole('button', { name: 'Save sponsor' }));
    await screen.findByText("Enter the sponsor's name.");
    await user.click(within(screen.getByRole('region', { name: 'Who submitters contact to add a sponsor' })).getByRole('button', { name: 'Save contact' }));
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
