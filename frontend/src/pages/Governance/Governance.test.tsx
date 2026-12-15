import { act, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeReviewApi;
const sign = (domain: string) => Object.assign(fake.of(domain), { status: 'signedOff', reviewer: 'Someone Else', signedOffAt: '2026-12-02T09:00:00.000Z' });
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  fake.me = { ...fake.me, oid: 'bea-oid', name: 'Bea Lin', roles: ['ba'], domains: [] };
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const open = async () => {
  renderApp('/submissions/r1/governance');
  return screen.findByRole('heading', { level: 1, name: /Governance: INN-2026-0007/ });
};

describe('after the decision', () => {
  it('still shows each domain and its sign-off, as the decision closes the reviews', async () => {
    sign('security');
    sign('legal');
    fake.stage = 'decided';
    await open();
    expect(await screen.findByText('Where each IT domain stands')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('No IT domain is reviewing this request.')).toBeNull());
    expect(screen.getAllByText(/Security/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Legal/).length).toBeGreaterThan(0);
  });
});

describe('governance is blocked until every IT domain has signed', () => {
  it('names who it waits for', async () => {
    await open();
    const blocked = await screen.findByText('Governance is blocked.');
    expect(blocked).toBeInTheDocument();
    expect(screen.getAllByText('Waiting for Security and Legal.').length).toBeGreaterThan(0);
    const send = screen.getByRole('button', { name: 'Send to governance' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    await userEvent.setup().click(send);
    expect(fake.writes()).toHaveLength(0);
  });

  it('names only the one that is left', async () => {
    sign('security');
    await open();
    expect((await screen.findAllByText('Waiting for Legal.')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Waiting for Security and Legal.')).toBeNull();
  });

  it('says a sign-off that is out of date is not a sign-off', async () => {
    sign('security');
    Object.assign(fake.of('legal'), { status: 'stale', reviewer: 'Lena Fox' });
    await open();
    expect((await screen.findAllByText('Waiting for Legal.')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Out of date: answers changed after sign-off').length).toBeGreaterThan(0);
  });

  it('is blocked by an open misroute flag and points to where it is resolved', async () => {
    sign('security');
    sign('legal');
    fake.flags.push({ id: 'f1', domain: 'legal', domainLabel: 'Legal', reason: 'Not ours.', by: { oid: 'x', name: 'Lena Fox' }, at: '2026-12-03T09:00:00.000Z', status: 'open' });
    await open();
    expect(await screen.findAllByText(/Legal was flagged as misrouted/)).not.toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Resolve the flag in the routing panel' })).toHaveAttribute('href', '/submissions/r1/workspace');
    expect(screen.getByRole('button', { name: 'Send to governance' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('sends the request to the chosen governance body once everyone has signed', async () => {
    const user = userEvent.setup();
    sign('security');
    sign('legal');
    await open();
    expect(await screen.findByText('Every IT domain has signed off.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to governance' }));
    expect(await screen.findByText('Choose which governance body decides.')).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);
    await user.click(screen.getByRole('radio', { name: 'EAC' }));
    await user.click(screen.getByRole('button', { name: 'Send to governance' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    expect(fake.writes()[0]).toMatchObject({ path: '/submissions/r1/transitions', body: { transitionId: 'toGovernance', governanceBodyId: 'eac', expectedVersion: 5 } });
    expect(await screen.findByRole('heading', { name: 'Record the decision' })).toBeInTheDocument();
  });
});

describe('recording the decision', () => {
  beforeEach(() => {
    fake.stage = 'governance';
    fake.answers['gov.body'] = 'eac';
    sign('security');
    sign('legal');
  });

  it('is blocked again when a reviewer has withdrawn', async () => {
    Object.assign(fake.of('legal'), { status: 'awaiting' });
    await open();
    expect((await screen.findAllByText('Waiting for Legal.')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('needs conditions for "Approved with conditions", then saves the form and records the decision', async () => {
    const user = userEvent.setup();
    await open();
    const record = await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    await user.click(record);
    expect(await screen.findByText('Choose what was decided.')).toBeInTheDocument();
    expect(screen.getByText('Enter the date of the decision.')).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);

    await user.click(screen.getByRole('radio', { name: 'Approved with conditions' }));
    // Reached with the keyboard, as a person who types the date would: a click would open the calendar first.
    const box = screen.getByRole('combobox', { name: /When was the decision made/ });
    act(() => box.focus());
    await user.keyboard('2026-03-31{Enter}');
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    expect(await screen.findByText(/Write the conditions/)).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);

    await user.type(screen.getByRole('textbox', { name: /What are the conditions/ }), 'Start with one clinic.');
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[0]).toMatchObject({ method: 'PATCH', body: { viewId: 'governanceDecision', commit: true, answers: { 'gov.body': 'eac', 'gov.decision': 'approvedWithConditions', 'gov.conditions': 'Start with one clinic.', 'gov.date': '2026-03-31' } } });
    expect(fake.writes()[1]).toMatchObject({ path: '/submissions/r1/transitions', body: { transitionId: 'recordDecision' } });
    expect(await screen.findByRole('heading', { name: 'The decision' })).toBeInTheDocument();
    expect(screen.getByText('Approved with conditions')).toBeInTheDocument();
  });

  it('lets a plain approval be recorded once the decision and date are on screen, with no stale "Answer ..." list', async () => {
    const user = userEvent.setup();
    await open();
    const button = await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('radio', { name: 'Approved' }));
    const box = screen.getByRole('combobox', { name: /When was the decision made/ });
    act(() => box.focus());
    await user.keyboard('2026-03-31{Enter}');
    expect(screen.queryByText(/to continue\./)).toBeNull();
    expect(screen.queryByText('Not yet:')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[1]).toMatchObject({ body: { transitionId: 'recordDecision' } });
  });

  it('does not ask for conditions on a plain approval', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    expect(screen.queryByRole('textbox', { name: /What are the conditions/ })).toBeNull();
  });
});

describe('access and accessibility', () => {
  it('is not available to a reviewer', async () => {
    fake.me = { ...fake.me, roles: ['domain:security'], domains: ['security'] };
    usePersonaStore.setState({ personaId: 'reviewer-security' });
    renderApp('/submissions/r1/governance');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
  });

  it('passes axe while blocked, and with the decision form', async () => {
    const first = renderApp('/submissions/r1/governance');
    await screen.findByText('Governance is blocked.');
    expect(await axe(first.container, noContrast)).toHaveNoViolations();
    first.unmount();
    fake.stage = 'governance';
    sign('security');
    sign('legal');
    const second = renderApp('/submissions/r1/governance');
    await within(await screen.findByRole('region', { name: 'Record the decision' })).findByRole('radio', { name: 'Declined' });
    expect(await axe(second.container, noContrast)).toHaveNoViolations();
  });
});

describe('governance shows only confirmed scores and the confirmed summary', () => {
  it('lists each domain\'s confirmed score with who confirmed it, and says "no confirmed score yet" for a draft', async () => {
    const ai = new FakeAiStaffApi();
    ai.install();
    ai.score.confirmed = { score: 4, rationale: 'Agreed.', rubricId: 'sample-rubric', sampleLabel: 'SAMPLE RUBRIC — not for decisions', confirmedBy: 'Rae Security', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false };
    ai.summary.confirmed = { text: 'The confirmed summary.', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false };
    ai.summary.draft = { suggestionId: 's', jobId: 'j', text: 'A draft nobody confirmed.', quotes: [], status: 'pending' };
    try {
      renderApp('/submissions/r1/governance');
      const scores = await screen.findByRole('region', { name: 'Scores from each IT domain' });
      expect(await within(scores).findAllByText('4 of 5')).not.toHaveLength(0);
      expect(within(scores).getAllByText(/Confirmed by Rae Security/).length).toBeGreaterThan(0);
      expect(within(scores).getAllByText('SAMPLE RUBRIC — not for decisions').length).toBeGreaterThan(0);
      expect(await screen.findByText('The confirmed summary.')).toBeInTheDocument();
      expect(screen.queryByText('A draft nobody confirmed.')).toBeNull();
      expect(ai.writes()).toHaveLength(0);
    } finally {
      ai.uninstall();
    }
  });
});
