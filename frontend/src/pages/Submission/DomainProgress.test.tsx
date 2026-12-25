import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeDoorsApi } from '../../test/fakeDoorsApi.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
let doors: FakeDoorsApi | undefined;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'sam-ortiz' });
});
afterEach(() => {
  doors?.uninstall();
  doors = undefined;
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const ids = ['data', 'security', 'legal'] as const;
const labels = { data: 'Data', security: 'Security', legal: 'Legal' };
const routing = [
  ...ids.slice(0, 2).map((domain) => ({ domain, label: labels[domain], routed: true, byDecision: true as const, reason: `${labels[domain]} reason` })),
  { domain: 'legal', label: 'Legal', routed: false, reason: 'Legal not needed' },
];
const reviews = [
  { domain: 'data', label: 'Data', status: 'signedOff' as const, signedOffAt: '2026-11-12T10:00:00.000Z', comment: 'Looks fine.' },
  { domain: 'security', label: 'Security', status: 'awaiting' as const },
];

describe('the request page: one list of IT domains', () => {
  it('shows exactly one open list with the heading, and no old disclosure for the same domains', async () => {
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    doors = new FakeDoorsApi([], 'submitter');
    doors.overview.submitterItems = ids.slice(0, 2).map((d) => ({ requirementId: `${d}.q`, domain: d, label: `${labels[d]} questions`, state: 'notStarted' as const, reason: '' }));
    doors.install();
    const { container } = renderApp('/submissions/a1');
    const heading = await screen.findByRole('heading', { name: 'IT domains working on this: 1 of 2 signed off' });
    const panel = heading.closest('section')!;
    expect(within(within(panel).getByRole('list', { name: 'IT domains' })).getAllByRole('listitem')).toHaveLength(2);
    // Changed on purpose (S23): "Not involved" is the fold "Not needed", beside the other folds.
    expect(screen.getByText('Not needed (1)')).toBeInTheDocument();
    expect(screen.queryByText(/Which IT domains are involved/)).toBeNull();
    expect(screen.queryByText(/Domain sign-offs/)).toBeNull();
    expect(screen.queryByRole('group', { name: 'What the IT domains are doing' })).toBeNull();
    expect(screen.queryByText('Data questions')).toBeNull();
    // each routed domain is named once on the page (the status block and strip do not name domains)
    expect(screen.getAllByText('Data')).toHaveLength(1);
    expect(screen.getAllByText('Security')).toHaveLength(1);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('the one line says the IT domains while a review is open, and the intake coordinator when none is', async () => {
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    fake.add({ id: 'a2', stage: 'triage', reference: 'ITR-2026-0002', answers: COMPLETE_ROUND1 });
    const { router } = renderApp('/submissions/a1');
    expect(await screen.findByText('With 2 IT domains, 1 signed off.')).toBeInTheDocument();
    await act(() => router.navigate('/submissions/a2'));
    await screen.findByRole('heading', { level: 1, name: 'Bedside discharge checklist' });
    expect(await screen.findByText('With the intake coordinator, today.')).toBeInTheDocument();
    expect(screen.queryByText(/IT domains, /)).toBeNull();
  });
});

describe('the Sent page and Home use the same holder rule', () => {
  it('Sent says which domains it went to once, with no status block repeating them, and "at the same time" never', async () => {
    fake.add({ id: 'p1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent', { state: { routedTo: ['Data', 'Security'] } }));
    const list = await screen.findByRole('list', { name: 'Sent to 2 IT domains' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Data', 'Security']);
    expect(screen.queryByLabelText('Where your request is now')).toBeNull();
    expect(screen.queryByText('The IT domains')).toBeNull();
    expect((document.body.textContent ?? '').match(/Data/g) ?? []).toHaveLength(1);
    expect((document.body.textContent ?? '').match(/at the same time/g) ?? []).toHaveLength(0);
  });

  // Changed on purpose (D-96): a Home row is the title and one small line; no "With {name}", no "Changed", no badge.
  it('Home says "With the intake coordinator" once, in the line, and never "With the intake team" or a named person', async () => {
    fake.add({ id: 'h1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Badge printing' } });
    fake.add({ id: 'h2', stage: 'triage', reference: 'ITR-2026-0002', assigneeName: 'Bea Lin', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Named one' } });
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByRole('link', { name: 'Badge printing' });
    expect(within(region).queryByText(/the intake team/i)).toBeNull();
    expect(within(region).queryByText(/Bea Lin|Changed/)).toBeNull();
    expect(within(region).getByText(/^Being reviewed\. ITR-2026-0001/)).toBeInTheDocument();
    expect(within(region).getByText(/^With the intake coordinator, today\. ITR-2026-0002/)).toBeInTheDocument();
  });
});

describe('an IT domain the AI added, on the request page (ARCH ai-routing-adds §8, D-81)', () => {
  const aiRouting = [
    ...routing,
    {
      domain: 'ai',
      label: 'AI',
      routed: true,
      reason: 'Added automatically by AI.',
      addedByAi: true as const,
      quotes: ['an assistant that reads each referral', 'it ranks them by urgency'],
    },
  ];
  // What a fake API must never be able to put on this page, even if it sent it.
  const leaky = aiRouting.map((r) =>
    r.domain === 'ai' ? { ...r, inference: 'SECRET-AI-SENTENCE', criterionText: 'SECRET-CRITERION', criterionId: 'ai.usesAI', confidence: 'strong' } : r,
  );

  it("lists it in the one list like any other, with the fixed words and the requester's own quotes", async () => {
    fake.add({
      id: 'a1',
      stage: 'domainReview',
      reference: 'ITR-2026-0001',
      answers: COMPLETE_ROUND1,
      routing: leaky,
      domainReviews: [...reviews, { domain: 'ai', label: 'AI', status: 'awaiting' as const }],
    });
    doors = new FakeDoorsApi([], 'submitter');
    doors.install();
    const { container } = renderApp('/submissions/a1');
    const heading = await screen.findByRole('heading', { name: 'IT domains working on this: 1 of 3 signed off' });
    const list = within(heading.closest('section')!).getByRole('list', { name: 'IT domains' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    // Changed on purpose (D-96): the reason is behind the name, not printed under every row.
    expect(screen.queryByText(/Added automatically by AI/)).toBeNull();
    const user = (await import('@testing-library/user-event')).default.setup();
    await user.click(within(list).getByRole('button', { name: /^AI/ }));
    expect(await screen.findByText(/Added automatically by AI\. Your request says/)).toBeInTheDocument();
    expect(screen.getByText('“an assistant that reads each referral”')).toBeInTheDocument();
    // Nothing of the AI's own words is on the page.
    const text = document.body.textContent ?? '';
    for (const secret of ['SECRET-AI-SENTENCE', 'SECRET-CRITERION', 'ai.usesAI', 'strong', 'confidence']) expect(text).not.toContain(secret);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('a request with no AI add reads exactly as before', async () => {
    fake.add({ id: 'a2', stage: 'domainReview', reference: 'ITR-2026-0002', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    doors = new FakeDoorsApi([], 'submitter');
    doors.install();
    renderApp('/submissions/a2');
    await screen.findByRole('heading', { name: 'IT domains working on this: 1 of 2 signed off' });
    expect(screen.queryByText(/Added automatically by AI/)).toBeNull();
    const user = (await import('@testing-library/user-event')).default.setup();
    await user.click(screen.getByRole('button', { name: /^Data/ }));
    expect(await screen.findByText('“Data reason”')).toBeInTheDocument();
  });

  it('the history says "IT domain added automatically by AI: AI" in the server\'s words', async () => {
    fake.add({
      id: 'a3',
      stage: 'domainReview',
      reference: 'ITR-2026-0003',
      answers: COMPLETE_ROUND1,
      routing: aiRouting,
      domainReviews: reviews,
      history: [
        {
          id: 'h1',
          at: '2026-12-16T10:00:00.000Z',
          actor: 'AI assistant',
          action: 'routing.aiAdded',
          label: 'IT domain added automatically by AI: AI',
          domain: 'ai',
        },
      ],
    } as never);
    doors = new FakeDoorsApi([], 'submitter');
    doors.install();
    const user = (await import('@testing-library/user-event')).default.setup();
    renderApp('/submissions/a3');
    await user.click(await screen.findByText(/^History/));
    expect(await screen.findByText('IT domain added automatically by AI: AI')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('routing.aiAdded');
  });
});
