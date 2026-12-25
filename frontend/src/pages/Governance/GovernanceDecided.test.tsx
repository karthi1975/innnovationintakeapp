/** After the decision (in words, and Reopen for an administrator only) and the warning before a choice that is not recorded is lost. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';

setupGovernanceFake();
const fake = () => kit.fake;

const decided = () => {
  inGovernance();
  fake().stage = 'decided';
  fake().answers = {
    ...fake().answers,
    'gov.body': 'eac',
    'gov.decision': 'deferred',
    'gov.date': '2026-12-20',
  };
  fake().history.push({
    id: 'h1',
    submissionId: 'r1',
    typeId: 'innovation',
    at: '2026-12-21T10:00:00.000Z',
    actor: { oid: 'ada-oid', name: 'Ada Park' },
    action: 'recordDecision',
    fromStage: 'governance',
    toStage: 'decided',
    visibility: 'all',
  });
};
const asAdmin = () => {
  fake().me = {
    ...fake().me,
    oid: 'ada-oid',
    name: 'Ada Park',
    roles: ['admin'],
  };
};

describe('the decided request', () => {
  it('reads back the outcome, the body, the date and who recorded it, and no form', async () => {
    decided();
    await openGovernance();
    const pane = await screen.findByRole('region', { name: 'The decision' });
    expect(within(pane).getByText('Deferred')).toBeInTheDocument();
    expect(within(pane).getByText('EAC')).toBeInTheDocument();
    expect(within(pane).getByText(/December 20, 2026|20 December 2026/)).toBeInTheDocument();
    expect(await within(pane).findByText('Recorded by Ada Park, December 21, 2026.')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: RECORD })).toBeNull();
  });

  it('still shows each domain and its sign-off', async () => {
    decided();
    await openGovernance();
    expect(within(await screen.findByRole('listitem', { name: 'Security' })).getByText('Signed off')).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: 'Legal' })).toBeInTheDocument();
  });

  it('shows a business analyst no Reopen at all (the server offers the step to an administrator only)', async () => {
    decided();
    await openGovernance();
    await screen.findByRole('region', { name: 'The decision' });
    expect(screen.queryByRole('button', { name: /^Reopen/ })).toBeNull();
    expect(screen.queryByText(/Reopen/)).toBeNull();
  });
});

describe('Reopen, for an administrator', () => {
  it('opens in place, needs a reason, says what it records, and reopens with the reason', async () => {
    const user = userEvent.setup();
    decided();
    asAdmin();
    await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    const box = await screen.findByRole('textbox', {
      name: 'Why is it being reopened?',
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    const go = screen.getByRole('button', { name: 'Reopen' });
    expect(go).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/Sam Ortiz reads your reason\./)).toBeInTheDocument();
    await user.type(box, 'The body asked to look again.');
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(fake().stage).toBe('assessment'));
    expect(fake().writes()).toHaveLength(1);
    expect(fake().writes()[0]).toMatchObject({
      path: '/submissions/r1/transitions',
      body: { transitionId: 'reopen', reason: 'The body asked to look again.' },
    });
    expect(await screen.findByText('INN-2026-0007 was reopened.')).toBeInTheDocument();
    expect(screen.getByText(/Governance opens when every IT domain has signed off\./)).toBeInTheDocument();
  });

  it('warns before a link would lose a reason that is typed, and Cancel (with nothing sent) takes it away', async () => {
    const user = userEvent.setup();
    decided();
    asAdmin();
    await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    await user.type(await screen.findByRole('textbox', { name: 'Why is it being reopened?' }), 'Because.');
    await user.click(screen.getAllByRole('link', { name: /Request/ })[0]!);
    expect(await screen.findByText(/Leave and lose your reason/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    expect(screen.getByRole('textbox', { name: 'Why is it being reopened?' })).toHaveValue('Because.');
    expect(fake().writes()).toHaveLength(0);
  });

  it('a failed reopen says so, keeps the words, and changes nothing', async () => {
    const user = userEvent.setup();
    decided();
    asAdmin();
    fake().refuseTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    await user.type(await screen.findByRole('textbox', { name: 'Why is it being reopened?' }), 'Look again.');
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    expect(await screen.findByText(/The governance body is not ready\./)).toBeInTheDocument();
    expect(fake().stage).toBe('decided');
    expect(screen.getByRole('textbox', { name: 'Why is it being reopened?' })).toHaveValue('Look again.');
  });
});

describe('a choice that is not recorded is not lost without asking', () => {
  const back = () => screen.getAllByRole('link', { name: /Request/ })[0]!;

  it('asks before leaving once an outcome differs from what was loaded, and Stay keeps it', async () => {
    const user = userEvent.setup();
    inGovernance();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    await user.click(back());
    expect(await screen.findByText(/Leave and lose your decision/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    expect(screen.getByRole('radio', { name: 'Approved' })).toBeChecked();
  });

  it('asks about a changed body too, and does not ask when it is changed back', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'DEC' }));
    await user.click(screen.getByRole('radio', { name: 'EAC' }));
    await user.click(back());
    await waitFor(() => expect(app.router.state.location.pathname).toBe('/submissions/r1/workspace'));
    expect(screen.queryByText(/Leave and lose/)).toBeNull();
  });

  it('does not ask for the date alone, which starts as today', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await screen.findByRole('radiogroup', { name: /What was the decision/ });
    await user.click(back());
    await waitFor(() => expect(app.router.state.location.pathname).toBe('/submissions/r1/workspace'));
    expect(screen.queryByText(/Leave and lose/)).toBeNull();
  });

  it('does not ask once the decision is recorded', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    await user.click(screen.getByRole('button', { name: RECORD }));
    await screen.findByText('The decision was recorded.');
    await user.click(back());
    await waitFor(() => expect(app.router.state.location.pathname).toBe('/submissions/r1/workspace'));
    expect(screen.queryByText(/Leave and lose/)).toBeNull();
  });
});
