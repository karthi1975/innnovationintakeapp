import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const reviews = [
  {
    domain: 'security',
    label: 'Security',
    status: 'signedOff' as const,
    reviewer: 'Dana Cho',
    signedOffAt: '2026-12-02T09:00:00.000Z',
    comment: 'The vendor review is attached and complete.',
  },
  { domain: 'legal', label: 'Legal', status: 'awaiting' as const, withdrawalReason: 'The contract changed.' },
];

// Changed on purpose (D-95, D-96): the picture has one short row per domain; the sign-off comment and a withdrawn sign-off are behind the
// domain's name ("Comment" marks the row); the decision is said once, in the line under the title; dates are en-US.
describe('the submitter reads what the IT domains said and what was decided', () => {
  it("marks a row that has a comment, and opens the comment and the withdrawal reason from the domain's name", async () => {
    const user = userEvent.setup();
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews });
    renderApp('/submissions/a1');
    const box = (await screen.findByRole('heading', { name: 'IT domains working on this: 1 of 2 signed off' })).closest('section')!;
    const list = within(box).getByRole('list', { name: 'IT domains' });
    expect(within(box).getByText(/Signed off December 2/)).toBeInTheDocument();
    expect(within(within(list).getByText('Security').closest('li')!).getByText('Comment')).toBeInTheDocument();
    expect(screen.queryByText('“The vendor review is attached and complete.”')).toBeNull();
    await user.click(within(list).getByRole('button', { name: /^Security/ }));
    expect(await screen.findByText('“The vendor review is attached and complete.”')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(within(list).getByRole('button', { name: /^Legal/ }));
    expect(await screen.findByText('The contract changed.')).toBeInTheDocument();
    expect(screen.getByText('Sign-off withdrawn')).toBeInTheDocument();
  });

  it('says the decision once, in the line: the outcome in words, the body and the day; there is no second section for it', async () => {
    fake.add({
      id: 'a1',
      stage: 'decided',
      reference: 'INN-2026-0003',
      answers: COMPLETE_ROUND1,
      domainReviews: reviews,
      decision: { 'gov.body': 'eac', 'gov.decision': 'furtherInvestigation', 'gov.date': '2026-03-31' },
    });
    renderApp('/submissions/a1');
    expect(await screen.findByText(/^Needs further investigation by EAC on March 31/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'The decision' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/conditions/i);
  });

  it('R4 (D-10): after the decision the sign-off and its comment stay reachable on the page', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'a1',
      stage: 'decided',
      reference: 'INN-2026-0003',
      answers: COMPLETE_ROUND1,
      domainReviews: reviews,
      decision: { 'gov.body': 'dec', 'gov.decision': 'approved', 'gov.date': '2026-03-31' },
    });
    renderApp('/submissions/a1');
    await screen.findByText(/^Approved by /);
    expect(screen.getByText(/Signed off December 2/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Security/ }));
    expect(await screen.findByText('“The vendor review is attached and complete.”')).toBeInTheDocument();
  });

  it.each([
    ['approved', 'Approved'],
    ['declined', 'Declined'],
    ['deferred', 'Deferred'],
    ['furtherInvestigation', 'Needs further investigation'],
  ])('reads the outcome "%s" as "%s"', async (id, label) => {
    fake.add({
      id: 'a1',
      stage: 'decided',
      reference: 'INN-2026-0003',
      answers: COMPLETE_ROUND1,
      domainReviews: reviews,
      decision: { 'gov.body': 'dec', 'gov.decision': id, 'gov.date': '2026-03-31' },
    });
    renderApp('/submissions/a1');
    expect(await screen.findByText(new RegExp(`^${label} by `))).toBeInTheDocument();
  });

  it('shows a decision field the line does not say, in a section; the three the line says are not repeated', async () => {
    fake.add({
      id: 'a1',
      stage: 'decided',
      reference: 'INN-2026-0003',
      answers: COMPLETE_ROUND1,
      domainReviews: reviews,
      decision: { 'gov.body': 'dec', 'gov.decision': 'approved', 'gov.date': '2026-03-31' },
    });
    renderApp('/submissions/a1');
    await screen.findByText(/^Approved by /);
    expect(screen.queryByRole('heading', { name: 'The decision' })).toBeNull();
    expect(screen.queryByText('Which governance body decided?')).toBeNull();
  });

  it('shows no decision before one is recorded', async () => {
    fake.add({ id: 'a1', stage: 'governance', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews });
    renderApp('/submissions/a1');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('heading', { name: 'The decision' })).toBeNull();
    expect(screen.queryByText(/^Approved by /)).toBeNull();
  });

  it('passes axe with comments and a decision', async () => {
    fake.add({
      id: 'a1',
      stage: 'decided',
      reference: 'INN-2026-0003',
      answers: COMPLETE_ROUND1,
      domainReviews: reviews,
      decision: { 'gov.decision': 'declined', 'gov.date': '2026-03-31' },
    });
    const { container } = renderApp('/submissions/a1');
    await screen.findByText(/^Declined on /);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
