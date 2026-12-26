/** Sponsors: "Make inactive" and "Make active" act at once, say so, offer Undo, never overwrite someone else's change, and never say "not done" when the answer is unknown (S34). */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeSponsorAdminApi } from '../../test/fakeSponsorAdminApi.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderApp } from '../../test/renderApp.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
let fake: FakeSponsorAdminApi;
let undoLoss: (() => void) | undefined;
beforeEach(() => {
  fake = new FakeSponsorAdminApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'ada-park' });
});
afterEach(() => {
  undoLoss?.();
  undoLoss = undefined;
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async () => {
  const app = renderApp('/admin/sponsors');
  await screen.findByRole('list', { name: 'Approved sponsors' });
  return app;
};
const row = (name: string) =>
  within(screen.getByRole('list', { name: 'Approved sponsors' }))
    .getByText(name, { selector: 'p, p *' })
    .closest('li') as HTMLElement;
const quinn = () => fake.sponsors.find((s) => s.id === 'sp1')!;

describe('Sponsors: one line each, and a switch that acts at once', () => {
  it('says Active or Inactive in words on each line, with one button that names what it does', async () => {
    await open();
    expect(within(row('Quinn Example')).getByText('Active')).toBeInTheDocument();
    expect(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' })).toBeInTheDocument();
    expect(within(row('Robin Sample')).getByText('Inactive')).toBeInTheDocument();
    expect(within(row('Robin Sample')).getByRole('button', { name: 'Make active: Robin Sample' })).toBeInTheDocument();
    // one main (red) button on the whole page
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('data-variant') === 'primary')).toHaveLength(1);
  });

  it('makes a sponsor inactive with one press: nothing else to confirm, the words say so, Undo is offered, the button stays where it was', async () => {
    const user = userEvent.setup();
    await open();
    const button = within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' });
    await user.click(button);
    await waitFor(() => expect(quinn().active).toBe(false));
    expect(fake.writes()).toHaveLength(1);
    expect(fake.writes()[0]).toMatchObject({
      method: 'PUT',
      path: '/admin/sponsors/sp1',
      body: { name: 'Quinn Example', email: 'sp1@example.org', department: 'Imaging', title: 'Director', active: false, expectedVersion: 1 },
    });
    const note = (await screen.findByText(/Quinn Example is now inactive\./)).closest('[role="status"]') as HTMLElement;
    expect(note).not.toBeNull();
    expect(note).toHaveTextContent('Quinn Example is now inactive. Drafts that name them cannot be sent until another sponsor is chosen.');
    expect(within(note).getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(await within(row('Quinn Example')).findByText('Inactive')).toBeInTheDocument();
    const again = within(row('Quinn Example')).getByRole('button', { name: 'Make active: Quinn Example' });
    expect(again).toHaveFocus();
    // Edit and the switch stand side by side, not under each other
    const actions = again.parentElement as HTMLElement;
    expect(getComputedStyle(actions).flexDirection).toBe('row');
    expect(within(actions).getByRole('button', { name: 'Edit Quinn Example' })).toBeInTheDocument();
  });

  it('Undo puts it back with the version the press returned, and says so', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(quinn().active).toBe(true));
    expect(fake.writes()[1]).toMatchObject({ body: { active: true, expectedVersion: 2 } });
    expect(await screen.findByText('Undone.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    await waitFor(() => expect(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' })).toHaveFocus());
  });

  it('a sponsor someone else changed is not overwritten by the button: nothing is sent over theirs, and their change shows', async () => {
    const user = userEvent.setup();
    await open();
    fake.changedElsewhere('sp1', { title: 'Their Title' });
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not changed.');
    expect(alert).toHaveTextContent('Someone else changed Quinn Example since this list was read. Their change is kept.');
    expect(quinn()).toMatchObject({ active: true, title: 'Their Title' });
    expect(await screen.findByText('Their Title')).toBeInTheDocument();
    expect(within(row('Quinn Example')).getByText('Active')).toBeInTheDocument();
  });

  it('a sponsor someone else changed is not overwritten by Undo either', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    fake.changedElsewhere('sp1', { title: 'Their Title' });
    await user.click(undo);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not undone.');
    expect(alert).toHaveTextContent('Their change is kept.');
    expect(quinn()).toMatchObject({ active: false, title: 'Their Title' });
    expect(await screen.findByText('Their Title')).toBeInTheDocument();
  });
});

describe('Sponsors: a lost answer is not "not done"', () => {
  it('says it could not tell, offers Reload, and after Reload shows what the server holds (taken)', async () => {
    const user = userEvent.setup();
    await open();
    undoLoss = loseNextWrite(true);
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    expect(screen.queryByText(/not changed|not done|could not reach/i)).toBeNull();
    // held back while in doubt: a second press sends nothing
    const before = fake.writes().length;
    await user.click(within(row('Robin Sample')).getByRole('button', { name: 'Make active: Robin Sample' }));
    expect(fake.writes().length).toBe(before);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was done.')).toBeNull());
    expect(await within(row('Quinn Example')).findByText('Inactive')).toBeInTheDocument();
  });

  it('after Reload of a press that did not arrive, the sponsor is still active and the button works', async () => {
    const user = userEvent.setup();
    await open();
    undoLoss = loseNextWrite(false);
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    await screen.findByText('We could not tell whether it was done.');
    undoLoss();
    undoLoss = undefined;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was done.')).toBeNull());
    expect(within(row('Quinn Example')).getByText('Active')).toBeInTheDocument();
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    await waitFor(() => expect(quinn().active).toBe(false));
  });
});

describe('Sponsors: focus and what is said', () => {
  it('a row that leaves a filtered list: focus goes to the note, which says it once; Undo brings the row back and focus to its button', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('radio', { name: 'Active' }));
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    await waitFor(() => expect(screen.queryByText('Quinn Example', { selector: 'p, p *' })).toBeNull());
    const note = await screen.findByText(/Quinn Example is now inactive\./);
    await waitFor(() => expect(note.closest('[tabindex="-1"]')).toHaveFocus());
    // focus moves the reading; the note is not also a second live announcement
    expect(screen.queryAllByRole('status').filter((s) => s.textContent?.includes('Quinn Example is now inactive'))).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' })).toHaveFocus());
  });

  it('while the row stays, the change is announced once, in one polite note', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    await screen.findByText(/Quinn Example is now inactive\./);
    expect(screen.getAllByRole('status').filter((s) => s.textContent?.includes('Quinn Example is now inactive'))).toHaveLength(1);
  });
});

describe('Sponsors: empty and accessible', () => {
  it('says what an empty list means', async () => {
    fake.sponsors = [];
    renderApp('/admin/sponsors');
    expect(await screen.findByText('No sponsors yet. Nobody can send a request until one is added.')).toBeInTheDocument();
  });

  it('has no axe violations with the note showing', async () => {
    const user = userEvent.setup();
    const { container } = await open();
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    await screen.findByText(/Quinn Example is now inactive\./);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('Sponsors: one message at a time, and a lost answer in the forms', () => {
  it('a new note replaces the form message, and the form message replaces the note', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Edit Robin Sample' }));
    const edit = screen.getByRole('region', { name: 'Edit Robin Sample' });
    await user.click(within(edit).getByRole('button', { name: 'Save sponsor' }));
    await screen.findByText('Robin Sample saved.');
    await user.click(within(row('Quinn Example')).getByRole('button', { name: 'Make inactive: Quinn Example' }));
    await screen.findByText(/Quinn Example is now inactive\./);
    expect(screen.queryByText('Robin Sample saved.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit Robin Sample' }));
    await user.click(within(screen.getByRole('region', { name: 'Edit Robin Sample' })).getByRole('button', { name: 'Save sponsor' }));
    await screen.findByText('Robin Sample saved.');
    expect(screen.queryByText(/Quinn Example is now inactive/)).toBeNull();
  });

  it('the sponsor form says it could not tell when its answer was lost, and keeps the words', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Add a sponsor' }));
    const f = screen.getByRole('region', { name: 'Add a sponsor' });
    for (const [label, v] of [
      ['Name', 'Jules Placeholder'],
      ['Work email', 'jules@example.org'],
      ['Department', 'Cardiology'],
      ['Title', 'Chief'],
    ] as const)
      await user.type(within(f).getByRole('textbox', { name: label }), v);
    undoLoss = loseNextWrite(true);
    await user.click(within(f).getByRole('button', { name: 'Save sponsor' }));
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    expect(screen.queryByText('The sponsor was not saved.')).toBeNull();
    expect(within(f).getByRole('textbox', { name: 'Name' })).toHaveValue('Jules Placeholder');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    // it was taken: the form closes and says so, rather than offering a second add that would be refused
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Add a sponsor' })).toBeNull());
    expect(await screen.findByText('Jules Placeholder added.')).toBeInTheDocument();
  });

  it('the contact panel says it could not tell when its answer was lost', async () => {
    const user = userEvent.setup();
    await open();
    const panel = screen.getByRole('region', { name: 'Who submitters contact to add a sponsor' });
    await user.type(within(panel).getByRole('textbox', { name: 'Name or team' }), 'Intake team');
    await user.type(within(panel).getByRole('textbox', { name: 'Email' }), 'intake@example.org');
    undoLoss = loseNextWrite(true);
    await user.click(within(panel).getByRole('button', { name: 'Save contact' }));
    expect(await screen.findByText('We could not tell whether it was done.')).toBeInTheDocument();
    expect(screen.queryByText('The contact was not saved.')).toBeNull();
    expect(within(panel).getByRole('textbox', { name: 'Name or team' })).toHaveValue('Intake team');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('We could not tell whether it was done.')).toBeNull());
  });
});
