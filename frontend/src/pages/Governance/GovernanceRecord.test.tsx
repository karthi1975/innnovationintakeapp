/** Recording the decision: the form, the sentence, the two writes, and what is said when one of them fails. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, typeDate, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });
const bodyOf = (n: number) =>
  fake().writes()[n]!.body as {
    answers: Record<string, unknown>;
    viewId?: string;
    transitionId?: string;
    expectedVersion: number;
  };
/** The help line under the choices of "What was the decision?" (D-90). */
const DECISION_HELP =
  'Deferred means it will be looked at later, or kept in the backlog. Needs further investigation means the governance body wants more facts before it decides.';

describe('the decision form', () => {
  beforeEach(() => inGovernance());

  it('offers the four outcomes in this order, with what Deferred and Needs further investigation mean under them, and nothing chosen', async () => {
    await openGovernance();
    const group = await screen.findByRole('radiogroup', {
      name: /What was the decision/,
    });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => (r as HTMLInputElement).labels?.[0]?.textContent),
    ).toEqual(['Approved', 'Declined', 'Deferred', 'Needs further investigation']);
    expect(screen.getByText(DECISION_HELP)).toBeVisible();
    expect(group).toHaveAccessibleDescription(expect.stringContaining('Deferred means it will be looked at later'));
    for (const r of within(group).getAllByRole('radio')) expect(r).not.toBeChecked();
    expect(screen.queryByText(/conditions/i)).toBeNull();
  });

  it("shows the body chosen on the coordinator's page, and lets it be changed", async () => {
    const user = userEvent.setup();
    await openGovernance();
    expect(await screen.findByRole('radio', { name: 'EAC' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'DEC' }));
    expect(screen.getByRole('radio', { name: 'DEC' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'EAC' })).not.toBeChecked();
  });

  it('has one strong button, unavailable with "Choose what was decided." until there is an outcome', async () => {
    const user = userEvent.setup();
    await openGovernance();
    await screen.findByRole('radiogroup', { name: /What was the decision/ });
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    expect(record()).toHaveAccessibleDescription('Choose what was decided.');
    await user.click(record());
    expect(fake().writes()).toHaveLength(0);
    expect(screen.queryByText(/^Records /)).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Approved' }));
    expect(record()).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText('Choose what was decided.')).toBeNull();
  });

  it('names the question that is missing when the outcome is there but the body is not', async () => {
    const user = userEvent.setup();
    fake().answers = { ...fake().answers };
    delete fake().answers['gov.body'];
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    expect(record()).toHaveAccessibleDescription('Still to answer: Which governance body decided?');
    await user.click(screen.getByRole('radio', { name: 'TISG' }));
    expect(record()).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('says what pressing it records, changing with each choice and matching what is then sent', async () => {
    const user = userEvent.setup();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 12, 0) });
    try {
      await openGovernance();
      await user.click(await screen.findByRole('radio', { name: 'Approved' }));
      expect(screen.getByText('Records “Approved” by EAC, December 23, 2026. Sam Ortiz reads it at once. Only an admin can reopen it.')).toBeInTheDocument();
      await user.click(screen.getByRole('radio', { name: 'Deferred' }));
      await user.click(screen.getByRole('radio', { name: 'DEC' }));
      await typeDate(user, '2026-12-03');
      const sentence = screen.getByText(/^Records /).textContent;
      expect(sentence).toBe('Records “Deferred” by DEC, December 3, 2026. Sam Ortiz reads it at once. Only an admin can reopen it.');
      await user.click(record());
      await waitFor(() => expect(fake().writes()).toHaveLength(2));
      expect(bodyOf(0).answers).toEqual({
        'gov.body': 'dec',
        'gov.decision': 'deferred',
        'gov.date': '2026-12-03',
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('recording', () => {
  beforeEach(() => inGovernance());

  it.each([
    ['approved', 'Approved'],
    ['declined', 'Declined'],
    ['deferred', 'Deferred'],
    ['furtherInvestigation', 'Needs further investigation'],
  ])('records "%s": saves the form, then takes the step, and reads it back as "%s"', async (id, label) => {
    const user = userEvent.setup();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: label }));
    await typeDate(user, '2026-03-31');
    await user.click(record());
    await waitFor(() => expect(fake().writes()).toHaveLength(2));
    expect(fake().writes()[0]).toMatchObject({
      method: 'PATCH',
      body: { viewId: 'governanceDecision', commit: true },
    });
    expect(bodyOf(0).answers).toEqual({
      'gov.body': 'eac',
      'gov.decision': id,
      'gov.date': '2026-03-31',
    });
    expect(fake().writes()[1]).toMatchObject({
      path: '/submissions/r1/transitions',
      body: { transitionId: 'recordDecision' },
    });
    // The step expects the version the save made.
    expect(bodyOf(1).expectedVersion).toBe(fake().version - 1);
    expect(fake().stage).toBe('decided');
    const decided = await screen.findByRole('region', {
      name: 'The decision',
    });
    expect(await within(decided).findByText(label)).toBeInTheDocument();
    expect(within(decided).getByText('EAC')).toBeInTheDocument();
    expect(await within(decided).findByText(/Recorded by Bea Lin, December 23, 2026\./)).toBeInTheDocument();
    expect(screen.getByText('The decision was recorded.')).toBeInTheDocument();
  });

  it('cannot be sent twice: a second press while it is sending does nothing', async () => {
    const user = userEvent.setup();
    let release: () => void = () => {};
    fake().holdTransition = new Promise<void>((r) => (release = r));
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    await user.click(record());
    await waitFor(() => expect(fake().writes()).toHaveLength(2));
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    expect(await screen.findByText('Recording the decision…')).toBeInTheDocument();
    await user.click(record());
    await user.keyboard('{Enter}');
    expect(fake().writes()).toHaveLength(2);
    release();
    await waitFor(() => expect(fake().stage).toBe('decided'));
    expect(fake().writes()).toHaveLength(2);
  });

  it('a save that fails says nothing was recorded, keeps every choice, and a second press tries again', async () => {
    const user = userEvent.setup();
    fake().failSaveOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    expect(await screen.findByText(/Nothing was recorded\./)).toBeInTheDocument();
    expect(
      fake()
        .writes()
        .map((w) => w.method),
    ).toEqual(['PATCH']);
    expect(screen.getByRole('radio', { name: 'Declined' })).toBeChecked();
    // The save may have gone through: a second press sends nothing until the page was read again (Reload), and then it goes.
    await user.click(record());
    expect(fake().writes().map((w) => w.method)).toEqual(['PATCH']);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/Nothing was recorded\./)).toBeNull());
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
  });

  it('a step refused with a reason after the save works says the choices are saved and the decision is not recorded; trying again only takes the step', async () => {
    const user = userEvent.setup();
    fake().refuseTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    const said = await screen.findByText(/The governance body is not ready\. Your choices are saved, but the decision was not recorded\./);
    expect(said.textContent).not.toMatch(/Nothing was recorded|try again/i);
    expect(
      fake()
        .writes()
        .map((w) => w.method),
    ).toEqual(['PATCH', 'POST']);
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
    // The second try did not save again.
    expect(
      fake()
        .writes()
        .map((w) => w.method),
    ).toEqual(['PATCH', 'POST', 'POST']);
    expect(bodyOf(2).expectedVersion).toBe(bodyOf(1).expectedVersion);
  });

  it('after a failed step, a changed choice is saved again from the version the first save made', async () => {
    const user = userEvent.setup();
    fake().refuseTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    await screen.findByText(/Your choices are saved, but/);
    await user.click(screen.getByRole('radio', { name: 'Deferred' }));
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
    expect(
      fake()
        .writes()
        .map((w) => w.method),
    ).toEqual(['PATCH', 'POST', 'PATCH', 'POST']);
    expect(bodyOf(2).answers['gov.decision']).toBe('deferred');
  });

  it('a conflict keeps every choice, says nothing was recorded, and offers Reload, which keeps the choices', async () => {
    const user = userEvent.setup();
    fake().conflictOnTransition = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Deferred' }));
    await typeDate(user, '2026-04-02');
    await user.click(record());
    const alert = (await screen.findByText('This request changed. Reload to see what is new.')).closest<HTMLElement>('[role=alert]')!;
    expect(within(alert).getByText(/Nothing was recorded\./)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Deferred' })).toBeChecked();
    fake().conflictOnTransition = false;
    await user.click(within(alert).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('This request changed. Reload to see what is new.')).toBeNull());
    expect(await screen.findByRole('radio', { name: 'Deferred' })).toBeChecked();
    expect(screen.getByRole('combobox', { name: /When was the decision made/ })).toHaveValue('2026-04-02');
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
  });
});
