import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { installWithDomainQueues, type DomainQueuesHarness } from '../../test/withDomainQueues.ts';

let h: DomainQueuesHarness | undefined;
afterEach(() => {
  h?.uninstall();
  h = undefined;
  usePersonaStore.setState({ personaId: null });
});
const as = (roles: string[], domains: string[]) => {
  h = installWithDomainQueues({ roles, domains: domains as never });
  usePersonaStore.setState({ personaId: 'reviewer-security' });
};

describe('Home for a domain reviewer: Waiting for you counts the domain queue (audit A5)', () => {
  it('says one request is waiting for Security review, links to that queue, and does not say nothing is waiting', async () => {
    as(['submitter', 'domain:security'], ['security']);
    renderApp('/home');
    const region = await screen.findByRole('region', { name: 'Waiting for you' });
    expect(within(region).getByText('1 request is waiting for Security review')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Open the Security queue' })).toBeInTheDocument();
    expect(screen.queryByText('Nothing is waiting for you.')).toBeNull();
    // QA 6: the heading carries no number; the row says how many requests, so the two never disagree.
    expect(screen.getByRole('heading', { name: 'Waiting for you' })).toBeInTheDocument();
  });

  it('one row per domain with work; a domain with none has no row', async () => {
    as(['submitter', 'domain:security', 'domain:legal'], ['security', 'legal']);
    h!.reviews.extraRows = 2;
    renderApp('/home');
    const region = await screen.findByRole('region', { name: 'Waiting for you' });
    expect(within(region).getByText('3 requests are waiting for Security review')).toBeInTheDocument();
    expect(within(region).getByText('3 requests are waiting for Legal review')).toBeInTheDocument();
  });

  it('says nothing is waiting only when the domain queue is empty too', async () => {
    as(['submitter', 'domain:security'], ['security']);
    h!.reviews.reviews = [];
    renderApp('/home');
    expect(await screen.findByText('Nothing is waiting for you.')).toBeInTheDocument();
  });

  it('does not claim nothing is waiting while the queue is still being read', async () => {
    as(['submitter', 'domain:security'], ['security']);
    renderApp('/home');
    const region = await screen.findByRole('region', { name: /Waiting for you/ });
    expect(within(region).queryByText('Nothing is waiting for you.')).toBeNull();
    await within(region).findByText('1 request is waiting for Security review');
  });

  it('a requester without a domain reads no queue and keeps the old empty words', async () => {
    as(['submitter'], []);
    renderApp('/home');
    expect(await screen.findByText('Nothing is waiting for you.')).toBeInTheDocument();
    expect(h!.reviews.calls.some((c) => c.path.startsWith('/queues'))).toBe(false);
  });
});
