import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { has } from '../../test/cssOf.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeReviewApi;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };

describe('the domain queue', () => {
  it('keeps the count of a status in the colour of its button, so it never fades into the hover fill', async () => {
    renderApp('/domains');
    const nav = await screen.findByRole('navigation', { name: /status/i });
    const count = (await within(nav).findAllByText(/^\d+$/))[0]!;
    expect(has(count, 'color', 'inherit')).toBe(true);
  });

  it('lists the requests routed to the reviewer\'s domain, each with why it is there', async () => {
    renderApp('/domains');
    expect(await screen.findByRole('heading', { level: 1, name: 'Security review queue' })).toBeInTheDocument();
    const row = (await screen.findByRole('link', { name: /^INN-2026-0007 / })).closest('tr')!;
    expect(within(row).getByText('Bedside discharge checklist')).toBeInTheDocument();
    expect(within(row).getByText('Routed to Security: this is not an existing service scope.')).toBeInTheDocument();
    expect(within(row).getByText('Waiting for review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^INN-2026-0007 / })).toHaveAttribute('href', '/submissions/r1/domains/security');
    // one link per row, holding the reference and the title, and its spoken name starts with the words on screen
    expect(within(row).getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'INN-2026-0007 Bedside discharge checklist' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Title' })).toBeNull();
    expect(screen.getByRole('columnheader', { name: 'Request' })).toBeInTheDocument();
    // only the reviewer's own domain is read
    expect(fake.calls.some((c) => c.path.includes('/domains/legal'))).toBe(false);
  });

  it('is in the menu for a reviewer', async () => {
    renderApp('/home');
    expect(await screen.findByRole('link', { name: 'Domain queue' })).toHaveAttribute('href', '/domains');
  });

  it('"Assign to me" assigns against the version on the row, without reading the review first, and does not lock it', async () => {
    const user = userEvent.setup();
    fake.of('security').version = 4;
    renderApp('/domains');
    await user.click(await screen.findByRole('button', { name: 'Assign INN-2026-0007 to me' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    expect(fake.writes()[0]).toMatchObject({ method: 'PUT', path: '/submissions/r1/domains/security/assignee', body: { oid: 'sec-oid', expectedVersion: 4 } });
    expect(fake.calls.some((c) => c.method === 'GET' && c.path === '/submissions/r1/domains/security')).toBe(false);
    expect(await screen.findByText(/assigned to you\. Anyone in Security can still sign off/)).toBeInTheDocument();
    const row = screen.getByRole('link', { name: /^INN-2026-0007 / }).closest('tr')!;
    expect(within(row).getByText('You')).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /Assign/ })).toBeNull();
  });

  it('says nothing changed when the assignment fails', async () => {
    const user = userEvent.setup();
    renderApp('/domains');
    await screen.findByRole('link', { name: /^INN-2026-0007 / });
    fake.conflictOnce = true;
    await user.click(screen.getByRole('button', { name: 'Assign INN-2026-0007 to me' }));
    expect(await screen.findByText(/Nothing changed\. It changed while you were looking/)).toBeInTheDocument();
  });

  it('shows one status at a time with counts, and an empty one in words', async () => {
    const user = userEvent.setup();
    renderApp('/domains');
    await screen.findByRole('link', { name: /^INN-2026-0007 / });
    const nav = screen.getByRole('navigation', { name: 'Review status' });
    expect(within(nav).getByRole('button', { name: /Waiting for review/ })).toHaveTextContent('1');
    await user.click(within(nav).getByRole('button', { name: /^Signed off/ }));
    expect(await screen.findByText('Nothing is signed off here.')).toBeInTheDocument();
  });

  it('pages 25 at a time', async () => {
    const user = userEvent.setup();
    fake.extraRows = 29;
    renderApp('/domains');
    await screen.findByRole('link', { name: /^INN-2026-0007 / });
    expect(screen.getAllByRole('link', { name: /^INN-/ })).toHaveLength(25);
    expect(screen.getByText('Showing 1–25 of 30')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next page of requests' }));
    await waitFor(() => expect(screen.getAllByRole('link', { name: /^INN-/ })).toHaveLength(5));
    expect(screen.getByText('Showing 26–30 of 30')).toBeInTheDocument();
  });

  it('is not available to someone who reviews no IT domain', async () => {
    fake.me = { ...fake.me, roles: ['submitter'], domains: [] };
    usePersonaStore.setState({ personaId: 'sam-ortiz' });
    renderApp('/domains');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
  });

  it('passes axe', async () => {
    const { container } = renderApp('/domains');
    await screen.findByRole('link', { name: /^INN-2026-0007 / });
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
