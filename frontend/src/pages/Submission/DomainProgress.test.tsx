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
  ...ids.slice(0, 2).map((domain) => ({ domain, label: labels[domain], routed: true, reason: `${labels[domain]} reason` })),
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
    expect(within(within(panel).getByRole('list', { name: /IT domains working on this/ })).getAllByRole('listitem')).toHaveLength(2);
    expect(within(panel).getByText('Not involved (1)')).toBeInTheDocument();
    expect(screen.queryByText(/Which IT domains are involved/)).toBeNull();
    expect(screen.queryByText(/Domain sign-offs/)).toBeNull();
    expect(screen.queryByRole('group', { name: 'What the IT domains are doing' })).toBeNull();
    expect(screen.queryByText('Data questions')).toBeNull();
    // each routed domain is named once on the page (the status block and strip do not name domains)
    expect(screen.getAllByText('Data')).toHaveLength(1);
    expect(screen.getAllByText('Security')).toHaveLength(1);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('who has it now is The IT domains while a review is open, and the intake team when none is', async () => {
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    fake.add({ id: 'a2', stage: 'triage', reference: 'ITR-2026-0002', answers: COMPLETE_ROUND1 });
    const { router } = renderApp('/submissions/a1');
    const status = await screen.findByLabelText('Where your request is');
    expect(within(status).getByText('The IT domains')).toBeInTheDocument();
    expect(within(status).queryByText('The intake team')).toBeNull();
    await act(() => router.navigate('/submissions/a2'));
    await screen.findByRole('heading', { level: 1, name: 'Bedside discharge checklist' });
    expect(within(screen.getByLabelText('Where your request is')).getByText('The intake team')).toBeInTheDocument();
  });
});

describe('the Sent page and Home use the same holder rule', () => {
  it('Sent says The IT domains once, and says "at the same time" only once', async () => {
    fake.add({ id: 'p1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent', { state: { routedTo: ['Data', 'Security'] } }));
    expect(await screen.findByText('Your request was sent to 2 IT domains: Data, Security.')).toBeInTheDocument();
    const status = screen.getByLabelText('Where your request is now');
    expect(within(status).getByText('The IT domains')).toBeInTheDocument();
    expect(within(status).queryByText('The intake team')).toBeNull();
    expect((document.body.textContent ?? '').match(/at the same time/g) ?? []).toHaveLength(0);
  });

  it('Home drops "With the intake team" when nobody is named, and keeps a named person', async () => {
    fake.add({ id: 'h1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Badge printing' } });
    fake.add({ id: 'h2', stage: 'triage', reference: 'ITR-2026-0002', assigneeName: 'Bea Lin', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Named one' } });
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByRole('link', { name: 'Badge printing' });
    expect(within(region).queryByText(/the intake team/i)).toBeNull();
    expect(within(region).getByText(/ITR-2026-0001 · Changed/)).toBeInTheDocument();
    expect(within(region).getByText(/ITR-2026-0002 · With Bea Lin · Changed/)).toBeInTheDocument();
  });
});
