import { screen, within } from '@testing-library/react';
import { rulesFor } from '../../test/cssOf.ts';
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
  { domain: 'security', label: 'Security', status: 'signedOff' as const, reviewer: 'Dana Cho', signedOffAt: '2026-12-02T09:00:00.000Z', comment: 'The vendor review is attached and complete.' },
  { domain: 'legal', label: 'Legal', status: 'awaiting' as const, withdrawalReason: 'The contract changed.' },
];

describe('the submitter reads what the IT domains said and what was decided', () => {
  it('shows each domain\'s comment and withdrawal reason without opening anything', async () => {
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews });
    renderApp('/submissions/a1');
    const box = (await screen.findByRole('heading', { name: 'IT domains working on this: 1 of 2 signed off' })).closest('section')!;
    expect(within(box).getByText('“The vendor review is attached and complete.”')).toBeInTheDocument();
    expect(within(box).getByText(/Signed off on 2 December/)).toBeInTheDocument();
    expect(within(box).getByText('Sign-off withdrawn: The contract changed.')).toBeInTheDocument();
  });

  it('shows the decision once it is recorded: the body, the outcome in words and the date, and nothing about conditions', async () => {
    fake.add({
      id: 'a1', stage: 'decided', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews,
      decision: { 'gov.body': 'eac', 'gov.decision': 'furtherInvestigation', 'gov.date': '2026-03-31' },
    });
    renderApp('/submissions/a1');
    const section = (await screen.findByRole('heading', { name: 'The decision' })).closest('section')!;
    expect(within(section).getByText('Needs further investigation')).toBeInTheDocument();
    expect(within(section).queryByText(/conditions/i)).toBeNull();
    expect(within(section).getByText('EAC')).toBeInTheDocument();
    expect(within(section).getByText('March 31, 2026')).toBeInTheDocument();
  });

  it('R4 (D-10): after the decision the sign-off and its comment stay on the page', async () => {
    // The server keeps a review the decision closed when its domain is still routed (a removed domain's is dropped); this page just shows what it is sent.
    // The server side of this is tested in backend/test/review/requesterAfterDecision.test.ts, because this fake serves the list as given.
    fake.add({
      id: 'a1', stage: 'decided', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews,
      decision: { 'gov.body': 'dec', 'gov.decision': 'approved', 'gov.date': '2026-03-31' },
    });
    renderApp('/submissions/a1');
    await screen.findByRole('heading', { name: 'The decision' });
    expect(screen.getByText('“The vendor review is attached and complete.”')).toBeInTheDocument();
    expect(screen.getByText(/Signed off on 2 December/)).toBeInTheDocument();
  });

  it.each([
    ['approved', 'Approved'],
    ['declined', 'Declined'],
    ['deferred', 'Deferred'],
    ['furtherInvestigation', 'Needs further investigation'],
  ])('reads the outcome "%s" as "%s"', async (id, label) => {
    fake.add({ id: 'a1', stage: 'decided', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews, decision: { 'gov.body': 'dec', 'gov.decision': id, 'gov.date': '2026-03-31' } });
    renderApp('/submissions/a1');
    const section = (await screen.findByRole('heading', { name: 'The decision' })).closest('section')!;
    expect(within(section).getByText(label)).toBeInTheDocument();
  });

  it('shows no decision section before a decision is recorded', async () => {
    fake.add({ id: 'a1', stage: 'governance', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews });
    renderApp('/submissions/a1');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('heading', { name: 'The decision' })).toBeNull();
  });

  it('passes axe with comments and a decision', async () => {
    fake.add({ id: 'a1', stage: 'decided', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews, decision: { 'gov.decision': 'declined', 'gov.date': '2026-03-31' } });
    const { container } = renderApp('/submissions/a1');
    await screen.findByRole('heading', { name: 'The decision' });
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('a decided request on its own page (Part 5)', () => {
  const decided = () =>
    fake.add({ id: 'a1', stage: 'decided', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, domainReviews: reviews, decision: { 'gov.body': 'dec', 'gov.decision': 'approved', 'gov.date': '2026-03-31' } });

  it('does not say "Nothing recorded by the intake team yet." next to a recorded decision', async () => {
    decided();
    renderApp('/submissions/a1');
    await screen.findByRole('heading', { name: 'The decision' });
    expect(screen.queryByText('Nothing recorded by the intake team yet.')).toBeNull();
  });

  it('still says it for a request in review that has nothing recorded and no decision', async () => {
    fake.add({ id: 'a2', stage: 'domainReview', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, domainReviews: reviews });
    renderApp('/submissions/a2');
    expect(await screen.findByText('Nothing recorded by the intake team yet.')).toBeInTheDocument();
  });

  it('wears the same badge colour as on Home: Decided is green in both places', async () => {
    decided();
    const page = renderApp('/submissions/a1');
    const title = await screen.findByRole('heading', { level: 1 });
    const badge = within(title.parentElement as HTMLElement).getByText('Decided');
    const detail = rulesFor(badge).map((r) => r.css).join('|');
    page.unmount();
    renderApp('/');
    const row = await screen.findByText('Decided');
    expect(rulesFor(row).map((r) => r.css).join('|')).toBe(detail);
  });
});
