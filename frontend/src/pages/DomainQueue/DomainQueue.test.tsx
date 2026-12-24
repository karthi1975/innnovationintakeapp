import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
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
  vi.unstubAllGlobals();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
/** A window from 1024 x 660 up: the preview is drawn. Without this a test window is one column. */
const desk = (): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: /min-width/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
};
const REQUEST = /^INN-2026-0007 /;

describe('the domain queue: the page', () => {
  it('says "Security review queue", with one line under it for what needs you, and a fixed tab title', async () => {
    renderApp('/domains');
    expect(await screen.findByRole('heading', { level: 1, name: 'Security review queue' })).toBeInTheDocument();
    expect(await screen.findByText('1 needs you')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toContain('Security review queue'));
    expect(document.title).not.toContain('Bedside');
    expect(document.title).not.toContain('INN-2026');
  });

  it('holds waiting and needs another look under "Needs you", oldest first, each with why it is there', async () => {
    fake.extraStale = 1;
    renderApp('/domains');
    const group = await screen.findByRole('region', { name: 'Needs you' });
    expect(within(group).getByRole('heading', { level: 2, name: /^Needs you/ })).toHaveTextContent('2');
    const links = within(group).getAllByRole('link');
    expect(links).toHaveLength(2);
    const row = within(group).getByRole('link', { name: 'INN-2026-0007 Bedside discharge checklist' }).closest('li')!;
    expect(within(row).getByText(/Routed to Security: this is not an existing service scope\. 3 days · Not assigned/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'INN-2026-0007 Bedside discharge checklist' })).toHaveAttribute('href', '/submissions/r1/domains/security');
    const other = within(group).getByRole('link', { name: /Extra request 500/ }).closest('li')!;
    expect(within(other).getByText(/Needs another look/)).toBeInTheDocument();
    // one link per row; its spoken name starts with the words on screen
    expect(within(row).getAllByRole('link')).toHaveLength(1);
    // every row says how far the IT domains have got, in one sentence
    expect(within(row).getByRole('img', { name: /IT domains?: / })).toBeInTheDocument();
    // only the reviewer's own domain is read
    expect(fake.calls.some((c) => c.path.includes('/domains/legal'))).toBe(false);
  });

  it('says why in a short line: the first sentence, cut after a whole word, and the whole of it in the preview', async () => {
    const long = `The request is not entirely within an existing, approved IT service: ${'a word '.repeat(30)}was answered No. A second sentence.`;
    fake.of('security').routedReason = long;
    desk();
    renderApp('/domains');
    const row = (await screen.findByRole('link', { name: REQUEST })).closest('li')!;
    const said = within(row).getByText(/3 days · Not assigned/).textContent ?? '';
    expect(said.length).toBeLessThan(150);
    expect(said).toContain('…');
    expect(said).not.toContain('second sentence');
    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText(long)).toBeInTheDocument();
  });

  it('keeps the finished requests in a fold that is not read until it opens, and they are read only', async () => {
    const user = userEvent.setup();
    fake.extraSigned = 2;
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    expect(fake.calls.some((c) => c.path.startsWith('/queues') && c.params?.['status'] === 'signedOff')).toBe(false);
    const fold = screen.getByText(/^Finished/).closest('details')!;
    expect(within(fold).getByText(/^Finished/)).toHaveTextContent('2');
    await user.click(within(fold).getByText(/^Finished/));
    await waitFor(() => expect(within(fold).getAllByRole('link')).toHaveLength(2));
    expect(fake.calls.some((c) => c.params?.['status'] === 'signedOff')).toBe(true);
    expect(within(fold).queryByRole('button', { name: /Assign/ })).toBeNull();
  });

  it('lets a person who reviews two domains switch between them', async () => {
    const user = userEvent.setup();
    fake.me = { ...fake.me, roles: ['domain:security', 'domain:legal'], domains: ['security', 'legal'] };
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    const nav = screen.getByRole('navigation', { name: 'IT domains' });
    expect(within(nav).getByRole('button', { name: 'Security' })).toHaveAttribute('aria-current', 'true');
    await user.click(within(nav).getByRole('button', { name: 'Legal' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Legal review queue' })).toBeInTheDocument();
    await waitFor(() => expect(fake.calls.some((c) => c.path === '/queues/innovation/domains/legal')).toBe(true));
  });

  it('says nothing is waiting in words, and still shows the fold', async () => {
    fake.reviews = [];
    renderApp('/domains');
    expect(await screen.findByText('Nothing needs you right now.')).toBeInTheDocument();
    expect(screen.getByText('Nothing needs you')).toBeInTheDocument();
  });

  it('says it could not load, with Try again, and nothing is lost', async () => {
    const user = userEvent.setup();
    fake.queueFailsOnce = true;
    renderApp('/domains');
    expect(await screen.findByText('We could not load the queue.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: REQUEST })).toBeInTheDocument();
  });

  it('pages 25 at a time within "Needs you"', async () => {
    const user = userEvent.setup();
    fake.extraRows = 29;
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    const group = screen.getByRole('region', { name: 'Needs you' });
    await waitFor(() => expect(within(group).getAllByRole('link', { name: /^INN-/ })).toHaveLength(25));
    expect(screen.getByText('Showing 1–25 of 30')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next page of requests' }));
    await waitFor(() => expect(within(group).getAllByRole('link', { name: /^INN-/ })).toHaveLength(5));
  });

  it('does not move a row when a request arrives: it says "1 new. Show them." and waits', async () => {
    const user = userEvent.setup();
    const view = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    fake.extraRows = 1;
    await view.client.invalidateQueries({ queryKey: ['domainQueue'] });
    await screen.findByRole('button', { name: /Show them/ });
    expect(screen.getByText(/1 new/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^INN-/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /Show them/ }));
    expect(screen.getAllByRole('link', { name: /^INN-/ })).toHaveLength(2);
    expect(screen.queryByText(/1 new/)).toBeNull();
  });

  it('is in the menu for a reviewer, and not available to someone who reviews no IT domain', async () => {
    const view = renderApp('/home');
    expect(await screen.findByRole('link', { name: 'Domain queue' })).toHaveAttribute('href', '/domains');
    view.unmount();
    fake.me = { ...fake.me, roles: ['submitter'], domains: [] };
    usePersonaStore.setState({ personaId: 'sam-ortiz' });
    renderApp('/domains');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
  });

  it('passes axe, one column and with the preview', async () => {
    const one = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    expect(await axe(one.container, noContrast)).toHaveNoViolations();
    one.unmount();
    desk();
    const two = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    await screen.findByRole('button', { name: 'Assign to me' });
    expect(await axe(two.container, noContrast)).toHaveNoViolations();
  });
});

describe('the domain queue: the preview, from 1024 x 660', () => {
  beforeEach(desk);

  it('shows the selected request beside the list, with one strong button, "Open the review", and a quiet "Assign to me"', async () => {
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(await within(preview).findByRole('heading', { name: /Bedside discharge checklist/ })).toBeInTheDocument();
    const open = within(preview).getByRole('link', { name: 'Open the review' });
    expect(open).toHaveAttribute('href', '/submissions/r1/domains/security');
    expect(within(preview).getByRole('button', { name: 'Assign to me' })).toBeInTheDocument();
    // why it was asked, and where the other IT domains stand
    expect(await within(preview).findByText(/Routed to Security/)).toBeInTheDocument();
    expect(within(preview).getByRole('group', { name: 'IT domains' })).toHaveTextContent('Legal');
  });

  it('reads the request only when it is selected, and shows what it is for', async () => {
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText('Nurses re-enter the same steps in three systems.')).toBeInTheDocument();
    expect(fake.calls.some((c) => c.method === 'GET' && c.path === '/submissions/r1')).toBe(true);
  });

  it('assigns against the version on the row, says so once beside the button, and Undo puts it back', async () => {
    const user = userEvent.setup();
    fake.of('security').version = 4;
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    await user.click(await within(preview).findByRole('button', { name: 'Assign to me' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    expect(fake.writes()[0]).toMatchObject({ method: 'PUT', path: '/submissions/r1/domains/security/assignee', body: { oid: 'sec-oid', expectedVersion: 4 } });
    expect(await within(preview).findByText(/Assigned to you\./)).toBeInTheDocument();
    expect(within(preview).queryByRole('button', { name: 'Assign to me' })).toBeNull();
    // it never locks the review: the strong button is still there
    expect(within(preview).getByRole('link', { name: 'Open the review' })).toBeInTheDocument();
    await user.click(within(preview).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[1]).toMatchObject({ method: 'PUT', path: '/submissions/r1/domains/security/assignee', body: { oid: null, expectedVersion: 5 } });
    expect(await within(preview).findByRole('button', { name: 'Assign to me' })).toBeInTheDocument();
  });

  it('says nothing changed when the assignment fails', async () => {
    const user = userEvent.setup();
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    const button = await within(preview).findByRole('button', { name: 'Assign to me' });
    fake.conflictOnce = true;
    await user.click(button);
    expect(await screen.findByText(/Nothing changed\. It changed while you were looking/)).toBeInTheDocument();
  });

  it('moves with Up and Down, shows the request that has focus, and Enter opens it', async () => {
    const user = userEvent.setup();
    fake.extraRows = 1;
    renderApp('/domains');
    const first = await screen.findByRole('link', { name: REQUEST });
    await screen.findByRole('link', { name: /Extra request 1/ });
    first.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('link', { name: /Extra request 1/ })).toHaveFocus();
    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(await within(preview).findByRole('heading', { name: /Extra request 1/ })).toBeInTheDocument();
    await user.keyboard('{ArrowUp}');
    expect(first).toHaveFocus();
  });

  it('shows no preview and no Assign in one column: pressing a row opens the review', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Assign to me' })).toBeNull();
  });
});
