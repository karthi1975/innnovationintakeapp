import { act, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeAiStaffApi, insightsDraft } from '../../test/fakeAiStaffApi.ts';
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
/** The line under the choices of "What was the decision?" (D-90). */
const DECISION_HELP = 'Deferred means it will be looked at later, or kept in the backlog. Needs further investigation means the governance body wants more facts before it decides.';
/** Types the date with the keyboard, as a person would: a click would open the calendar first. */
const typeDate = async (user: ReturnType<typeof userEvent.setup>, iso: string) => {
  const box = screen.getByRole('combobox', { name: /When was the decision made/ });
  act(() => box.focus());
  await user.clear(box);
  await user.keyboard(`${iso}{Enter}`);
};
const open = async () => {
  renderApp('/submissions/r1/governance');
  return screen.findByRole('heading', { level: 1, name: /^INN-2026-0007 / });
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

describe('after the decision: no new draft is offered', () => {
  it('the page keeps the confirmed summary but offers no "Draft insights with AI" or "Draft again with AI"', async () => {
    const ai = new FakeAiStaffApi();
    ai.summary.confirmed = { text: 'The confirmed summary.', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false };
    ai.install();
    try {
      sign('security');
      sign('legal');
      fake.stage = 'decided';
      await open();
      expect(await screen.findByText('The confirmed summary.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Draft (insights|again) with AI$/ })).toBeNull();
    } finally {
      ai.uninstall();
    }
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
    expect(screen.getAllByText('Needs another look').length).toBeGreaterThan(0);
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

  it('carries the body chosen in "Send to governance" into "Record the decision": chosen, changeable, and the outcome never pre-chosen', async () => {
    const user = userEvent.setup();
    sign('security');
    sign('legal');
    await open();
    await user.click(await screen.findByRole('radio', { name: 'EAC' }));
    await user.click(screen.getByRole('button', { name: 'Send to governance' }));
    await screen.findByRole('heading', { name: 'Record the decision' });
    const record = screen.getByRole('heading', { name: 'Record the decision' }).closest('section')!;
    expect(within(record).getByRole('radio', { name: 'EAC' })).toBeChecked();
    const outcomes = within(record).getAllByRole('radio').filter((r) => !['EAC', 'DEC'].includes((r as HTMLInputElement).labels?.[0]?.textContent ?? ''));
    expect(outcomes.length).toBeGreaterThan(0);
    expect(outcomes.every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    await user.click(within(record).getByRole('radio', { name: 'DEC' }));
    expect(within(record).getByRole('radio', { name: 'DEC' })).toBeChecked();
    expect(within(record).getByRole('radio', { name: 'EAC' })).not.toBeChecked();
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
    await waitFor(() => expect(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' })).toHaveAttribute('aria-disabled', 'true'));
    expect(screen.getAllByText(/Not yet:/).length).toBeGreaterThan(0);
  });

  it('offers the four outcomes in this order, with what Deferred and Needs further investigation mean under them, and no conditions field', async () => {
    await open();
    const group = await screen.findByRole('radiogroup', { name: /What was the decision/ });
    expect(within(group).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Approved', 'Declined', 'Deferred', 'Needs further investigation']);
    // The help line is always in view (not folded away) and is read with the choices.
    expect(screen.getByText(DECISION_HELP)).toBeVisible();
    expect(group).toHaveAccessibleDescription(expect.stringContaining('Deferred means it will be looked at later'));
    expect(screen.queryByRole('textbox', { name: /conditions/i })).toBeNull();
    expect(screen.queryByText(/conditions/i)).toBeNull();
  });

  it('records "Needs further investigation": asks for the decision first, then saves the form and records it, with no conditions asked', async () => {
    const user = userEvent.setup();
    await open();
    const record = await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    await user.click(record);
    expect(await screen.findByText('Choose what was decided.')).toBeInTheDocument();
    // The date already holds today's date (D-77), so it is not asked for; the decision still is.
    expect(screen.queryByText('Enter the date of the decision.')).toBeNull();
    expect(fake.writes()).toHaveLength(0);

    await user.click(screen.getByRole('radio', { name: 'Needs further investigation' }));
    expect(screen.queryByText('Choose what was decided.')).toBeNull();
    // Reached with the keyboard, as a person who types the date would: a click would open the calendar first.
    const box = screen.getByRole('combobox', { name: /When was the decision made/ });
    act(() => box.focus());
    await user.clear(box);
    await user.keyboard('2026-03-31{Enter}');
    expect(screen.queryByRole('textbox', { name: /conditions/i })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[0]).toMatchObject({ method: 'PATCH', body: { viewId: 'governanceDecision', commit: true } });
    expect((fake.writes()[0]!.body as { answers: unknown }).answers).toEqual({ 'gov.body': 'eac', 'gov.decision': 'furtherInvestigation', 'gov.date': '2026-03-31' });
    expect(fake.writes()[1]).toMatchObject({ path: '/submissions/r1/transitions', body: { transitionId: 'recordDecision' } });
    expect(await screen.findByRole('heading', { name: 'The decision' })).toBeInTheDocument();
    const panel = screen.getByRole('heading', { name: 'The decision' }).closest('section')!;
    expect(within(panel).getByText('Needs further investigation')).toBeInTheDocument();
    expect(within(panel).queryByText(/conditions/i)).toBeNull();
  });

  it('D10: a conflict says "Nothing was recorded." once, not twice', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: 'Deferred' }));
    await typeDate(user, '2026-04-02');
    fake.conflictOnTransition = true;
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    const said = await screen.findByText(/This request changed since you opened it/);
    expect((said.textContent ?? '').match(/Nothing was recorded\./g)).toHaveLength(1);
  });

  it('records "Deferred" the same way, with the request moving to Decided', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: 'Deferred' }));
    await typeDate(user, '2026-04-02');
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect((fake.writes()[0]!.body as { answers: unknown }).answers).toEqual({ 'gov.body': 'eac', 'gov.decision': 'deferred', 'gov.date': '2026-04-02' });
    expect(fake.writes()[1]).toMatchObject({ body: { transitionId: 'recordDecision' } });
    expect(fake.stage).toBe('decided');
    const panel = (await screen.findByRole('heading', { name: 'The decision' })).closest('section')!;
    expect(within(panel).getByText('Deferred')).toBeInTheDocument();
    expect(screen.getByText('Decided')).toBeInTheDocument();
  });

  it.each([
    ['approved', 'Approved'],
    ['declined', 'Declined'],
    ['deferred', 'Deferred'],
    ['furtherInvestigation', 'Needs further investigation'],
  ])('records "%s" and shows it back as "%s", whichever of the four is chosen', async (id, label) => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: label }));
    await typeDate(user, '2026-03-31');
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect((fake.writes()[0]!.body as { answers: unknown }).answers).toEqual({ 'gov.body': 'eac', 'gov.decision': id, 'gov.date': '2026-03-31' });
    expect(fake.writes()[1]).toMatchObject({ path: '/submissions/r1/transitions', body: { transitionId: 'recordDecision' } });
    const panel = (await screen.findByRole('heading', { name: 'The decision' })).closest('section')!;
    expect(within(panel).getByText(label)).toBeInTheDocument();
    expect(screen.queryByText(/conditions/i)).toBeNull();
  });

  it('lets a plain approval be recorded once the decision and date are on screen, with no stale "Answer ..." list', async () => {
    const user = userEvent.setup();
    await open();
    const button = await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('radio', { name: 'Approved' }));
    const box = screen.getByRole('combobox', { name: /When was the decision made/ });
    act(() => box.focus());
    await user.clear(box);
    await user.keyboard('2026-03-31{Enter}');
    expect(screen.queryByText(/to continue\./)).toBeNull();
    expect(screen.queryByText('Not yet:')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[1]).toMatchObject({ body: { transitionId: 'recordDecision' } });
  });
});

describe('a request pinned to a definition stored before D-90 (still offering "Approved with conditions" and asking for its conditions)', () => {
  // What a table seeded before the change still holds as version 1. The page reads the choices from the definition it is given.
  const oldDefinition = () => {
    const d = structuredClone(fake.definition);
    const decision = d.questions.find((q) => q.id === 'gov.decision')!;
    decision.options = [
      { id: 'approved', label: 'Approved' },
      { id: 'approvedWithConditions', label: 'Approved with conditions' },
      { id: 'deferred', label: 'Deferred' },
      { id: 'declined', label: 'Declined' },
    ];
    delete decision.caption;
    const at = d.questions.findIndex((q) => q.id === 'gov.decision');
    const when = { label: 'Approved with conditions', eq: [{ answer: 'gov.decision' }, 'approvedWithConditions'] } as never;
    d.questions.splice(at + 1, 0, { id: 'gov.conditions', sectionId: 'gov', label: 'What are the conditions?', type: 'longText', groups: [], required: when, visibleWhen: when });
    d.views.find((v) => v.id === 'governanceDecision')!.questionIds = ['gov.body', 'gov.decision', 'gov.conditions', 'gov.date'];
    return d;
  };
  beforeEach(() => {
    fake.stage = 'governance';
    fake.answers['gov.body'] = 'eac';
    sign('security');
    sign('legal');
    fake.definition = oldDefinition();
  });

  it('does not crash: it shows the choices that definition holds, and no conditions field', async () => {
    await open();
    const group = await screen.findByRole('radiogroup', { name: /What was the decision/ });
    expect(within(group).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(['Approved', 'Approved with conditions', 'Deferred', 'Declined']);
    expect(screen.queryByRole('textbox', { name: /conditions/i })).toBeNull();
  });

  it('still records an outcome that needs nothing more', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: 'Declined' }));
    await typeDate(user, '2026-03-31');
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect((fake.writes()[0]!.body as { answers: unknown }).answers).toEqual({ 'gov.body': 'eac', 'gov.decision': 'declined', 'gov.date': '2026-03-31' });
    expect(await screen.findByRole('heading', { name: 'The decision' })).toBeInTheDocument();
  });

  it('cannot record "Approved with conditions": the page has no field for the conditions, so the server\'s reason is shown, nothing is recorded, and after a reload the step stays blocked', async () => {
    const user = userEvent.setup();
    const first = renderApp('/submissions/r1/governance');
    await screen.findByRole('heading', { level: 1, name: /^INN-2026-0007 / });
    await user.click(await screen.findByRole('radio', { name: 'Approved with conditions' }));
    await typeDate(user, '2026-03-31');
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    // The answers are saved, then the step is refused because the stored definition still requires the conditions.
    expect(await screen.findAllByText(/Answer .What are the conditions\?. to continue\./)).not.toHaveLength(0);
    expect(await screen.findByText(/Nothing was recorded\./)).toBeInTheDocument();
    expect(fake.stage).toBe('governance');
    expect(screen.queryByRole('heading', { name: 'The decision' })).toBeNull();
    // After a reload what is saved still names that outcome without its conditions: the step is blocked, with the reason, and no field can fix it.
    first.unmount();
    renderApp('/submissions/r1/governance');
    const blocked = await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    await waitFor(() => expect(blocked).toHaveAttribute('aria-disabled', 'true'));
    expect(screen.getAllByText(/Answer .What are the conditions\?. to continue\./).length).toBeGreaterThan(0);
    expect(screen.queryByRole('textbox', { name: /conditions/i })).toBeNull();
  });
});

describe('the date of the decision starts as today (D-77)', () => {
  beforeEach(() => {
    // Only the clock: 16 December 2026, in the evening, in the machine's own time zone.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 16, 21, 30) });
    fake.stage = 'governance';
    fake.answers['gov.body'] = 'eac';
    sign('security');
    sign('legal');
  });
  afterEach(() => vi.useRealTimers());
  const dateBox = () => screen.getByRole('combobox', { name: /When was the decision made/ });

  it('shows today in the field and in words beside it, and nothing else is pre-filled', async () => {
    await open();
    await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    expect(dateBox()).toHaveValue('2026-12-16');
    expect(screen.getByText('Today, 16 December 2026. Change it if the body decided on another day.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Approved' })).not.toBeChecked();
    for (const name of ['Declined', 'Deferred', 'Needs further investigation']) expect(screen.getByRole('radio', { name })).not.toBeChecked();
  });

  it('has one line of help under the date, not two: no year-month-day line while the date is readable', async () => {
    await open();
    await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    expect(screen.getByText('Today, 16 December 2026. Change it if the body decided on another day.')).toBeInTheDocument();
    expect(screen.queryByText(/Type the date as year-month-day/)).toBeNull();
  });

  it('says how to type the date only after what was typed cannot be read', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    act(() => dateBox().focus());
    await user.clear(dateBox());
    await user.keyboard('someday soon');
    await user.tab();
    expect(await screen.findByText(/That is not a date we can read\. Type the date as year-month-day, for example 2026-03-31, or choose it from the calendar\./)).toBeInTheDocument();
  });

  it('saves today when the person leaves it, in one save and one step', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[0]).toMatchObject({ method: 'PATCH', body: { commit: true, answers: { 'gov.decision': 'approved', 'gov.date': '2026-12-16' } } });
  });

  it('keeps a past date the person types, and says it in words instead of "Today"', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    act(() => dateBox().focus());
    await user.clear(dateBox());
    await user.keyboard('2026-12-03{Enter}');
    expect(await screen.findByText('3 December 2026')).toBeInTheDocument();
    expect(screen.queryByText(/^Today,/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[0]).toMatchObject({ body: { answers: { 'gov.date': '2026-12-03' } } });
  });

  it('keeps a future date the person types', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    act(() => dateBox().focus());
    await user.clear(dateBox());
    await user.keyboard('2027-01-10{Enter}');
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[0]).toMatchObject({ body: { answers: { 'gov.date': '2027-01-10' } } });
  });

  it('a person who clears it is asked for it, and nothing is saved', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('radio', { name: 'Approved' }));
    act(() => dateBox().focus());
    await user.clear(dateBox());
    await user.keyboard('{Tab}');
    await user.click(screen.getByRole('button', { name: 'Record decision for INN-2026-0007' }));
    expect(await screen.findByText('Enter the date of the decision.')).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);
  });

  it('uses the person\'s own calendar day: 23:30 local time is still the same day, not the next one in UTC', async () => {
    vi.setSystemTime(new Date(2026, 11, 16, 23, 30));
    await open();
    await screen.findByRole('button', { name: 'Record decision for INN-2026-0007' });
    expect(dateBox()).toHaveValue('2026-12-16');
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

describe('after "Send to governance" the insights button is read again', () => {
  it('drops its "Not yet" reason without a reload', async () => {
    const ai = new FakeAiStaffApi();
    ai.summary.request = { allowed: false, reasons: ['The request is not with governance yet.'] };
    ai.install();
    try {
      const user = userEvent.setup();
      sign('security');
      sign('legal');
      renderApp('/submissions/r1/governance');
      expect(await screen.findByText('The request is not with governance yet.')).toBeInTheDocument();
      // The server now allows it: the page must ask again after the send.
      ai.summary.request = { allowed: true, reasons: [] };
      await user.click(await screen.findByRole('radio', { name: 'EAC' }));
      await user.click(screen.getByRole('button', { name: 'Send to governance' }));
      await screen.findByRole('heading', { name: 'Record the decision' });
      await waitFor(() => expect(screen.queryByText('The request is not with governance yet.')).toBeNull());
      expect(screen.getByRole('button', { name: 'Draft insights with AI' })).not.toHaveAttribute('aria-disabled', 'true');
    } finally {
      ai.uninstall();
    }
  });
});

describe('governance drafts and confirms the combined insights in two actions', () => {
  it('Draft insights with AI, then Confirm: the lead confirms before anyone else sees it', async () => {
    const ai = new FakeAiStaffApi();
    ai.nextSummaryDraft = insightsDraft();
    ai.install();
    try {
      const user = userEvent.setup();
      renderApp('/submissions/r1/governance');
      await user.click(await screen.findByRole('button', { name: 'Draft insights with AI' }));
      await screen.findByText('Draft, not confirmed');
      expect(screen.getByText('Where the domains differ')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Confirm the insights' }));
      expect(await screen.findByText(/Confirmed by Bea Lin/)).toBeInTheDocument();
      expect(ai.writes().map((w) => w.path)).toEqual(['/submissions/r1/ai-jobs', '/submissions/r1/committee-summary/decision']);
    } finally {
      ai.uninstall();
    }
  });
});
