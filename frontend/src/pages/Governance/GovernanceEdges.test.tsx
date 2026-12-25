/** Edges of the governance page: a reopened request starts empty, a lost answer is not called "not recorded", final stages, and reads that fail. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { inGovernance, kit, openGovernance, RECORD, setupGovernanceFake } from '../../test/governanceKit.ts';
import { failGets, reread } from '../../test/rereads.ts';

setupGovernanceFake();
const fake = () => kit.fake;
const record = () => screen.getByRole('button', { name: RECORD });
const asReopened = () => {
  inGovernance();
  Object.assign(fake().answers, { 'gov.decision': 'approved', 'gov.date': '2020-01-01' });
};

describe('a request that comes back to governance after a reopen', () => {
  it('starts with only the saved body: no outcome chosen, the date as today', async () => {
    asReopened();
    await openGovernance();
    expect(await screen.findByRole('radio', { name: 'EAC' })).toBeChecked();
    for (const r of within(screen.getByRole('radiogroup', { name: /What was the decision/ })).getAllByRole('radio')) expect(r).not.toBeChecked();
    expect(screen.getByRole('combobox', { name: /When was the decision made/ })).not.toHaveValue('2020-01-01');
    expect(record()).toHaveAttribute('aria-disabled', 'true');
    expect(record()).toHaveAccessibleDescription('Choose what was decided.');
  });

  it('starts afresh when the request left governance and came back while the page stayed open', async () => {
    const user = userEvent.setup();
    inGovernance();
    const app = await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    fake().stage = 'assessment';
    await reread(app.client);
    await screen.findByText(/Governance opens when every IT domain has signed off\./);
    Object.assign(fake().answers, { 'gov.decision': 'declined' });
    fake().stage = 'governance';
    await reread(app.client);
    const group = await screen.findByRole('radiogroup', { name: /What was the decision/ });
    for (const r of within(group).getAllByRole('radio')) expect(r).not.toBeChecked();
  });
});

describe('an answer that never came', () => {
  it('on the step: says it could not be confirmed, not "not recorded", and offers Reload', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().dropTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await user.click(record());
    const note = (await screen.findByText(/We could not confirm that the decision was recorded\./)).closest<HTMLElement>('[role=alert]')!;
    expect(note.textContent).not.toMatch(/not recorded|Nothing was recorded/);
    await user.click(within(note).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(/We could not confirm/)).toBeNull());
  });

  it('on the save: "Nothing was recorded." stays true', async () => {
    const user = userEvent.setup();
    inGovernance();
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    const original = api.defaults.adapter as (c: never) => Promise<unknown>;
    const undo = failGets(/never-matches/);
    undo();
    api.defaults.adapter = (async (c: { method?: string }) => {
      if (c.method === 'patch') {
        api.defaults.adapter = original as never;
        const { AxiosError } = await import('axios');
        throw new AxiosError('Network Error', 'ERR_NETWORK', c as never);
      }
      return original(c as never);
    }) as never;
    await user.click(record());
    expect(await screen.findByText(/Nothing was recorded\./)).toBeInTheDocument();
  });

  it('on reopen: says it could not be confirmed and offers Reload', async () => {
    const user = userEvent.setup();
    inGovernance();
    fake().stage = 'decided';
    fake().me = { ...fake().me, oid: 'ada-oid', name: 'Ada Park', roles: ['admin'] };
    fake().dropTransitionOnce = true;
    await openGovernance();
    await user.click(await screen.findByRole('button', { name: 'Reopen…' }));
    await user.type(await screen.findByRole('textbox', { name: 'Why is it being reopened?' }), 'Look again.');
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    expect(await screen.findByText(/We could not confirm that it was reopened\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });
});

describe('a request that is not in governance', () => {
  it('in a final stage says where it is, not that governance is waiting for sign-offs', async () => {
    inGovernance();
    fake().stage = 'disqualified';
    await openGovernance();
    expect(screen.getByText(/This request is in “.+”\./)).toBeInTheDocument();
    expect(screen.queryByText(/Governance opens when/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to the request' })).toHaveAttribute('href', '/submissions/r1/workspace');
  });
});

describe('reads that fail beside the page', () => {
  const requirement = { requirementId: 'sec-q', domain: 'security', viewId: 'round2', label: 'Security questions' } as never;
  const setup = () => {
    inGovernance();
    fake().of('security').requirements = [requirement];
  };

  it("says the IT domains' answers could not be loaded, offers Try again, and the form still works", async () => {
    const user = userEvent.setup();
    setup();
    const undo = failGets(/\/doors$/);
    await openGovernance();
    const alert = (await screen.findByText('We could not load the IT domains’ answers.')).closest<HTMLElement>('[role=alert]')!;
    expect(screen.getByRole('radio', { name: 'Approved' })).toBeInTheDocument();
    undo();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText('We could not load the IT domains’ answers.')).toBeNull());
  });

  it('says it is loading, not that there are no answers, while they load', async () => {
    setup();
    const original = api.defaults.adapter as (c: never) => Promise<unknown>;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    api.defaults.adapter = (async (c: { url?: string }) => {
      if (/\/doors$/.test(c.url ?? '')) await gate;
      return original(c as never);
    }) as never;
    try {
      await openGovernance();
      expect(await screen.findByText('Loading the IT domains’ answers…')).toBeInTheDocument();
      release();
      await waitFor(() => expect(screen.queryByText('Loading the IT domains’ answers…')).toBeNull());
    } finally {
      release();
      api.defaults.adapter = original as never;
    }
  });

  it('shows nothing false when the history cannot be read: no "Recorded by" line', async () => {
    inGovernance();
    fake().stage = 'decided';
    fake().answers = { ...fake().answers, 'gov.decision': 'approved', 'gov.date': '2026-12-20' };
    failGets(/\/history/);
    await openGovernance();
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(screen.queryByText(/Recorded by/)).toBeNull();
  });

  it('lists only the drawn questions in the decided pane: a saved answer of a hidden question is not shown', async () => {
    inGovernance();
    const d = structuredClone(fake().definition);
    const when = { label: 'x', eq: [{ answer: 'gov.decision' }, 'approvedWithConditions'] } as never;
    d.questions.push({ id: 'gov.conditions', sectionId: 'gov', label: 'What are the conditions?', type: 'longText', groups: [], visibleWhen: when });
    d.views.find((v) => v.id === 'governanceDecision')!.questionIds.push('gov.conditions');
    fake().definition = d;
    fake().stage = 'decided';
    fake().answers = { ...fake().answers, 'gov.decision': 'approved', 'gov.date': '2026-12-20', 'gov.conditions': 'Old words.' };
    await openGovernance();
    await screen.findByText('Approved');
    expect(screen.queryByText('Old words.')).toBeNull();
  });
});

describe('the old answer of an optional question the person leaves empty', () => {
  it('is cleared on the server with the new decision, not kept', async () => {
    const user = userEvent.setup();
    asReopened();
    const d = structuredClone(fake().definition);
    const when = { label: 'x', eq: [{ answer: 'gov.decision' }, 'approved'] } as never;
    d.questions.push({ id: 'gov.note', sectionId: 'gov', label: 'Any note?', type: 'longText', groups: [], visibleWhen: when });
    d.views.find((v) => v.id === 'governanceDecision')!.questionIds.push('gov.note');
    fake().definition = d;
    fake().answers['gov.note'] = 'Old note.';
    await openGovernance();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    expect(screen.getByRole('textbox', { name: /Any note/ })).toHaveValue('');
    await user.click(record());
    await waitFor(() => expect(fake().stage).toBe('decided'));
    expect((fake().writes()[0]!.body as { answers: Record<string, unknown> }).answers['gov.note']).toBeNull();
    expect(fake().answers['gov.note']).toBeUndefined();
  });
});
