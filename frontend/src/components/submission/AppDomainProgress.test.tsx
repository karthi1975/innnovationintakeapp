import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { AppDomainProgress } from './AppDomainProgress.tsx';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const routing = [
  { domain: 'data', label: 'Data', routed: true, reason: '"Does it use data?" is Yes (rule: Yes)' },
  { domain: 'security', label: 'Security', routed: true, reason: 'A new design is needed' },
  { domain: 'legal', label: 'Legal', routed: false, reason: 'No contract is involved' },
];

describe('AppDomainProgress: one list of IT domains', () => {
  it('is a real list under a heading with the count, each row with status in words and the reason', async () => {
    const { container } = render(
      <AppDomainProgress
        routing={routing}
        reviews={[
          { domain: 'data', label: 'Data', status: 'signedOff', signedOffAt: '2026-11-12T10:00:00.000Z', comment: 'All clear.' },
          { domain: 'security', label: 'Security', status: 'awaiting' },
        ]}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'IT domains working on this: 1 of 2 signed off' })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: /IT domains working on this/ });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText(/Signed off on 12 November/)).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Why: "Does it use data?" is Yes (rule: Yes)')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('“All clear.”')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Not started')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('says Working on it once the domain has started its questions, and Needs another look after a change', () => {
    render(
      <AppDomainProgress
        routing={routing}
        reviews={[
          { domain: 'data', label: 'Data', status: 'awaiting', withdrawalReason: 'The contract changed.' },
          { domain: 'security', label: 'Security', status: 'needsReReview' },
        ]}
        items={[{ requirementId: 'data.q', domain: 'data', label: 'Data questions', state: 'inProgress', reason: '' }]}
      />,
    );
    expect(screen.getByText('Working on it')).toBeInTheDocument();
    expect(screen.getByText('Needs another look')).toBeInTheDocument();
    expect(screen.getByText('Sign-off withdrawn: The contract changed.')).toBeInTheDocument();
    // the requirement name does not stand in for the domain's status
    expect(screen.queryByText('Data questions')).toBeNull();
  });

  it('does not say Working on it for a complete item with nothing saved (every question optional)', () => {
    const item = { requirementId: 'data.q', domain: 'data', label: 'Data questions', state: 'complete' as const, reason: '' };
    const { unmount } = render(<AppDomainProgress routing={routing} reviews={[]} items={[{ ...item, nothingSaved: true }]} />);
    expect(screen.queryByText('Working on it')).toBeNull();
    unmount();
    render(<AppDomainProgress routing={routing} reviews={[]} items={[item]} />);
    expect(screen.getByText('Working on it')).toBeInTheDocument();
  });

  it('names each domain once; domains that are not involved wait in a closed disclosure with their reason', () => {
    render(<AppDomainProgress routing={routing} reviews={[]} />);
    expect(screen.getAllByText('Data')).toHaveLength(1);
    const box = screen.getByText('Not involved (1)').closest('details') as HTMLDetailsElement;
    expect(box.open).toBe(false);
    expect(within(box).getByText('Legal')).toBeInTheDocument();
    expect(within(box).getByText('No contract is involved')).toBeInTheDocument();
  });

  it('shows a domain\'s status and reason only: its answers are never drawn, even if they were handed in', () => {
    render(
      <AppDomainProgress
        routing={routing}
        reviews={[{ domain: 'data', label: 'Data', status: 'awaiting' }]}
        items={[{ requirementId: 'data.q', domain: 'data', label: 'Data questions', state: 'inProgress', reason: '', content: { answers: { 'dq.a': 'PRIVATE-ANSWER' } } }]}
      />,
    );
    expect(document.body.textContent).not.toContain('PRIVATE-ANSWER');
    expect(screen.getByText('Working on it')).toBeInTheDocument();
  });

  it('says so when nothing is decided yet', () => {
    render(<AppDomainProgress routing={[]} reviews={[]} />);
    expect(screen.getByRole('heading', { name: 'IT domains working on this' })).toBeInTheDocument();
    expect(screen.getByText(/Not decided yet/)).toBeInTheDocument();
  });
});
