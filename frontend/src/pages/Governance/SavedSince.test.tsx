/**
 * Q1: after Reload, what a colleague saved since the page opened is shown truthfully. A field the person did not change takes the saved value
 * (one short line says so); a field they changed keeps their choice and says, beside it, what was saved by someone else. Nothing typed is lost,
 * nothing is sent by itself, and the person's own save is never called someone else's.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { inGovernance, kit, noContrast, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const colleagueSaves = (answers: Record<string, string>) => {
  Object.assign(fake().answers, answers);
  fake().version += 1;
};
const refusedThenReload = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: RECORD }));
  await screen.findByText(/This request changed/);
  await user.click(await screen.findByRole('button', { name: 'Reload' }));
  await waitFor(() => expect(screen.queryByText(/This request changed/)).toBeNull());
};
const THEIRS = (what: string) => new RegExp(`Saved since you opened this page: ${what}\\. Your choice is kept, and recording replaces what was saved\\.`);
const UPDATED = /Updated to what was saved since you opened this page: /;
const openAndChoose = async (user: ReturnType<typeof userEvent.setup>) => {
  inGovernance();
  const app = await openGovernance();
  await user.click(await screen.findByRole('radio', { name: 'Declined' }));
  return app;
};

describe('Reload after a colleague saved', () => {
  it('the case: Declined chosen, date as prefilled; a colleague saved Approved and 5 November: Declined is kept and says so, the date takes theirs and says so; Record sends exactly that', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    colleagueSaves({ 'gov.decision': 'approved', 'gov.date': '2026-11-05' });
    await refusedThenReload(user);
    expect(await screen.findByText(THEIRS('Approved'))).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
    expect(screen.getByText(UPDATED)).toHaveTextContent(/When was the decision made\?: November 5, 2026\./);
    await user.click(screen.getByRole('button', { name: RECORD }));
    await waitFor(() => expect(fake().answers['gov.decision']).toBe('declined'));
    expect(fake().answers['gov.date']).toBe('2026-11-05');
  });

  it('a field they did not change takes the saved value, with one line; the choice they made is not touched', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    colleagueSaves({ 'gov.body': 'dec' });
    await refusedThenReload(user);
    expect(await screen.findByText(UPDATED)).toHaveTextContent(/Which governance body decided\?: DEC\./);
    expect(screen.getByRole('radio', { name: 'DEC' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
    expect(screen.queryByText(/Saved since you opened this page/)).toBeNull();
  });

  it('both changed by the person: each keeps their choice and says what was saved by someone else; nothing is taken over', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    await user.click(screen.getByRole('radio', { name: 'DEC' }));
    colleagueSaves({ 'gov.decision': 'approved', 'gov.body': 'tisg' });
    await refusedThenReload(user);
    expect(await screen.findByText(THEIRS('Approved'))).toBeInTheDocument();
    expect(screen.getByText(THEIRS('TISG'))).toBeInTheDocument();
    expect(screen.queryByText(UPDATED)).toBeNull();
    expect(screen.getByRole('radio', { name: 'DEC' })).toBeChecked();
  });

  it('their own partial save (saved, the decision not recorded) is never called someone else', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    colleagueSaves({}); // the request moved
    Object.assign(fake().answers, { 'gov.decision': 'declined', 'gov.body': 'eac' }); // what this person saved, whose answer was lost
    await refusedThenReload(user);
    expect(screen.queryByText(/Saved since you opened this page/)).toBeNull();
    expect(screen.queryByText(UPDATED)).toBeNull();
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
  });

  it('their own save that worked (the step then failed) and a later change of choice: the saved value is theirs, never "someone else"', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    fake().refuseTransitionOnce = true;
    await user.click(screen.getByRole('button', { name: RECORD }));
    await screen.findByText(/Your choices are saved, but the decision was not recorded/);
    expect(fake().answers['gov.decision']).toBe('declined');
    await user.click(screen.getByRole('radio', { name: 'Deferred' }));
    fake().version += 1; // a change that is not about the form
    await refusedThenReload(user);
    expect(screen.queryByText(/Saved since you opened this page/)).toBeNull();
    expect(screen.getByRole('radio', { name: 'Deferred' })).toBeChecked();
  });

  it('a lost save of their own (Approved sent, the answer lost), then they choose Declined: the line does not say someone else saved it', async () => {
    const user = userEvent.setup();
    inGovernance();
    await openGovernance();
    colleagueSaves({ 'gov.decision': 'approved' }); // saved by the person's lost write; the page never heard
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await refusedThenReload(user);
    expect(await screen.findByText(THEIRS('Approved'))).toBeInTheDocument();
    expect(screen.queryByText(/Saved by someone else/i)).toBeNull();
  });

  it('a field they changed was cleared meanwhile, or an untouched one was: nothing misleading is shown and nothing is lost', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().answers['gov.decision'] = 'approved';
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    delete fake().answers['gov.decision']; // cleared by a colleague
    colleagueSaves({});
    await refusedThenReload(user);
    expect(screen.queryByText(/Saved since you opened this page/)).toBeNull();
    expect(screen.queryByText(UPDATED)).toBeNull();
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
  });

  it('after their own save the note is gone, also after another Reload, when the step is then refused', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    colleagueSaves({ 'gov.decision': 'approved' });
    await refusedThenReload(user);
    await screen.findByText(THEIRS('Approved'));
    fake().refuseTransitionOnce = true;
    await user.click(screen.getByRole('button', { name: RECORD }));
    await screen.findByText(/Your choices are saved, but the decision was not recorded/);
    expect(fake().answers['gov.decision']).toBe('declined');
    expect(screen.queryByText(/Saved since you opened this page/)).toBeNull();
    fake().version += 1; // a change that is not about the form
    await refusedThenReload(user);
    expect(screen.queryByText(/Saved since you opened this page/)).toBeNull();
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
  });

  it('something else about the request changed: no decision field is claimed to have changed', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    fake().version += 1;
    await refusedThenReload(user);
    expect(screen.queryByText(/Saved since you opened this page/)).toBeNull();
    expect(screen.queryByText(UPDATED)).toBeNull();
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
  });

  it('a second colleague change between Reload and Record is refused again; after Reload the record goes through', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    colleagueSaves({ 'gov.decision': 'approved' });
    await refusedThenReload(user);
    await screen.findByText(THEIRS('Approved'));
    colleagueSaves({ 'gov.decision': 'deferred' });
    await refusedThenReload(user);
    expect(await screen.findByText(THEIRS('Deferred'))).toBeInTheDocument();
    expect(screen.queryByText(THEIRS('Approved'))).toBeNull();
    await user.click(screen.getByRole('button', { name: RECORD }));
    await waitFor(() => expect(fake().answers['gov.decision']).toBe('declined'));
  });

  it('changing that field again takes its line away', async () => {
    const user = userEvent.setup();
    await openAndChoose(user);
    colleagueSaves({ 'gov.decision': 'approved' });
    await refusedThenReload(user);
    await screen.findByText(THEIRS('Approved'));
    await user.click(screen.getByRole('radio', { name: 'Deferred' }));
    expect(screen.queryByText(THEIRS('Approved'))).toBeNull();
  });

  it('passes axe with the lines shown', async () => {
    const user = userEvent.setup();
    const app = await openAndChoose(user);
    colleagueSaves({ 'gov.decision': 'approved', 'gov.date': '2026-11-05' });
    await refusedThenReload(user);
    await screen.findByText(THEIRS('Approved'));
    expect(await axe(app.container, noContrast)).toHaveNoViolations();
  });
});
