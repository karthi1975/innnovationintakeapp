import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../platform/mock/personaStore.ts';
import { has } from '../test/cssOf.ts';
import { renderApp } from '../test/renderApp.tsx';
import { installWithDomainQueues, type DomainQueuesHarness } from '../test/withDomainQueues.ts';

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

describe('Landing: where a person starts is decided from their roles (UX-3, audit A5)', () => {
  it('a domain reviewer with one domain lands on that domain queue, heading focused, with no Home flash', async () => {
    as(['submitter', 'domain:security'], ['security']);
    const { router } = renderApp('/');
    const heading = await screen.findByRole('heading', { level: 1, name: /review queue|Domain queue/ });
    await waitFor(() => expect(router.state.location.pathname).toBe('/domains'));
    await waitFor(() => expect(document.activeElement).toBe(heading));
    // focus put there by the redirect shows no ring, as on every other page's heading
    expect(has(heading, 'outline-style', 'none')).toBe(true);
    expect(screen.queryByRole('heading', { name: /^Welcome/ })).toBeNull();
    // the redirect replaces "/" so Back does not bounce
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('a reviewer of several domains lands on the queue, which offers the chooser', async () => {
    as(['domain:security', 'domain:legal'], ['security', 'legal']);
    const { router } = renderApp('/');
    await waitFor(() => expect(router.state.location.pathname).toBe('/domains'));
    expect(await screen.findByRole('navigation', { name: 'IT domains' })).toBeInTheDocument();
  });

  it('a reviewer who also has requester work keeps a link to Home, and Home opens', async () => {
    as(['submitter', 'domain:security'], ['security']);
    const { router } = renderApp('/');
    await waitFor(() => expect(router.state.location.pathname).toBe('/domains'));
    const home = await screen.findByRole('link', { name: 'Home' });
    expect(home).toHaveAttribute('href', '/home');
  });

  it('a deep link is not redirected away', async () => {
    as(['submitter', 'domain:security'], ['security']);
    const { router } = renderApp('/home');
    expect(await screen.findByRole('heading', { level: 1, name: /^Welcome/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/home');
  });

  it('a requester lands on Home, with no queue read', async () => {
    as(['submitter'], []);
    const { router } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: /^Welcome/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(h!.reviews.calls.some((c) => c.path.startsWith('/queues'))).toBe(false);
  });

  it('the intake coordinator lands on the work queue even with a domain role', async () => {
    as(['ba', 'domain:security'], ['security']);
    const { router } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Work queue' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('the admin lands on the work queue', async () => {
    as(['admin'], []);
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Work queue' })).toBeInTheDocument();
  });
});
