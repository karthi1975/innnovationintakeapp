/**
 * The two plain pages (ARCH-all-screens 8, S35): one heading, one line, one way back. The way back goes to "/", which opens the
 * start page of the person's own role. "You cannot open this page" never says whether the thing asked for exists.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../platform/mock/personaStore.ts';
import { FakeWorkspaceApi } from '../test/fakeWorkspaceApi.ts';
import { renderApp } from '../test/renderApp.tsx';
import { installWithDomainQueues, type DomainQueuesHarness } from '../test/withDomainQueues.ts';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const main = () => screen.getByRole('main');
const linksInMain = () => [...main().querySelectorAll('a, button')];

let on: { uninstall: () => void } | null = null;
beforeEach(() => usePersonaStore.setState({ personaId: 'sam-ortiz' }));
afterEach(() => {
  on?.uninstall();
  on = null;
  usePersonaStore.setState({ personaId: null });
});
const submitter = (): DomainQueuesHarness => {
  const h = installWithDomainQueues({ roles: ['submitter'], domains: [] });
  on = h;
  return h;
};

describe.each([
  { name: 'cannot open', route: '/admin', heading: 'You cannot open this page', line: 'This page is not available to you.', tab: 'Not available' },
  { name: 'not found', route: '/no/such/page', heading: 'We could not find that page', line: 'The address may be wrong.', tab: 'Page not found' },
])('plain page: $name', ({ route, heading, line, tab }) => {
  it('has one heading, one line, one way back, its own tab title, and passes axe', async () => {
    submitter();
    const { container } = renderApp(route);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(linksInMain()).toHaveLength(1);
    const back = screen.getByRole('link', { name: 'Go to your start page' });
    expect(back).toHaveAttribute('href', '/');
    expect(back).toHaveAttribute('data-variant', 'primary');
    expect(document.title).toMatch(new RegExp(`${tab} · Innovation Intake$`));
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('the way back suits the role', () => {
  const press = async () => userEvent.click(await screen.findByRole('link', { name: 'Go to your start page' }));

  it('a requester gets Home', async () => {
    submitter();
    renderApp('/no/such/page');
    await press();
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
  });

  it('the intake team gets the work queue', async () => {
    const fake = new FakeWorkspaceApi();
    fake.install();
    on = fake;
    usePersonaStore.setState({ personaId: 'bea-lin' });
    renderApp('/admin');
    await press();
    expect(await screen.findByRole('heading', { level: 1, name: 'Work queue' })).toBeInTheDocument();
  });

  it('a reviewer of an IT domain gets their queue', async () => {
    on = installWithDomainQueues({ roles: ['submitter'], domains: ['security'] });
    const { router } = renderApp('/admin');
    await press();
    await waitFor(() => expect(router.state.location.pathname).toBe('/domains'));
  });
});

describe('"You cannot open this page" does not reveal whether the thing exists', () => {
  it('is word for word the same for a request that is there and for one that is not', async () => {
    const words: string[] = [];
    for (const id of ['r1', 'no-such-request']) {
      const fake = new FakeWorkspaceApi();
      fake.install();
      fake.add({ id: 'r1', title: 'A private title' });
      fake.me = { ...fake.me, roles: ['submitter'], domains: [] };
      const view = renderApp(`/submissions/${id}/workspace`);
      await screen.findByRole('heading', { level: 1, name: 'You cannot open this page' });
      words.push(`${document.title}|${main().textContent}`);
      expect(fake.calls.some((c) => c.path.startsWith('/submissions'))).toBe(false);
      view.unmount();
      fake.uninstall();
    }
    expect(words[0]).toBe(words[1]);
    expect(words[0]).not.toContain('A private title');
  });
});
