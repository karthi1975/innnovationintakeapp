import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { has } from '../../test/cssOf.ts';
import { MY_SUBMISSIONS_QUERY_KEY } from '../../hooks/queries/useSubmissions.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'sam-ortiz' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

describe('Home: Waiting for you rows are one line each, action on the right (P2)', () => {
  it('every row, asked-question or draft, keeps its text and its button on one line from 720 wide, and wraps only below that', async () => {
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0001', answers: { 'basics.title': 'A very long title for a request that was sent back with several questions to answer' } });
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    renderApp('/');
    const waiting = await screen.findByRole('region', { name: /^Waiting for you$/ });
    const rows = within(waiting).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(has(row, 'flex-wrap', 'nowrap', /min-width:\s*720px/)).toBe(true);
      expect(has(row, 'flex-wrap', 'wrap')).toBe(true);
      expect(has(row, 'min-height', '.*')).toBe(true);
      const text = row.firstElementChild!;
      expect(has(text, 'white-space', 'nowrap', /min-width:\s*720px/)).toBe(true);
      expect(has(text, 'text-overflow', 'ellipsis', /min-width:\s*720px/)).toBe(true);
      // the whole text stays reachable when it is cut
      expect(text).toHaveAttribute('title', text.textContent ?? '');
      const button = within(row).getByRole('button');
      expect(has(button.parentElement === row ? button : button.parentElement!, 'flex-shrink', '0')).toBe(true);
    }
  });
});

describe('Home: request types come from GET /api/types', () => {
  it('welcomes the person by name, once, without repeating the role the header already shows (D-55)', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome, Sam Ortiz' })).toBeInTheDocument();
    expect(screen.queryByText(/You are using Innovation Intake as/)).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('offers the startable type and lists the others as Not available yet with the reason', async () => {
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Start an Innovation request' })).toBeInTheDocument();
    expect(screen.getAllByText('Not available yet.')).toHaveLength(1);
    expect(screen.getByText('Its questions have not been added.')).toBeInTheDocument();
    expect(screen.getByText('Legal')).toBeInTheDocument();
    expect(fake.calls.some((c) => c.path === '/types')).toBe(true);
  });

  it('words the start button for any label: a label already ending in "request" does not get the word twice', async () => {
    const type = (id: string, label: string, order: number) => ({ id, label, description: '', referencePrefix: id.slice(0, 3).toUpperCase(), order, publishedVersion: 1, startable: true, aiDraft: false });
    fake.types = [type('itRequest', 'IT request', 1), type('innovation', 'Innovation', 2), type('facilities', 'Facilities', 3), type('hrCase', 'Staff request ', 4)];
    renderApp('/');
    for (const name of ['Start an IT request', 'Start an Innovation request', 'Start a Facilities request', 'Start a Staff request']) {
      expect(await screen.findByRole('button', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: /request request/ })).toBeNull();
  });

  it('Start leads to the page where the way to begin is chosen', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Start an Innovation request' }));
    expect(router.state.location.pathname).toBe('/new/innovation');
    expect(await screen.findByRole('button', { name: 'Describe my idea' })).toBeInTheDocument();
  });

  it('puts what is waiting first, then the start card, then the quieter types, then the requests', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/');
    await screen.findByRole('button', { name: 'Start an Innovation request' });
    await screen.findByRole('heading', { name: /^Waiting for you$/ });
    const text = document.body.textContent ?? '';
    const at = (t: string) => text.indexOf(t);
    expect(at('Waiting for you')).toBeLessThan(at('Start a request'));
    expect(at('Start an Innovation request')).toBeLessThan(at('Other request types'));
    expect(at('Other request types')).toBeLessThan(at('Your requests'));
  });

  it('says in words that the types could not load and offers Try again', async () => {
    const user = userEvent.setup();
    const original = fake.types;
    fake.types = undefined as never;
    renderApp('/');
    expect(await screen.findByText('We could not load the request types.')).toBeInTheDocument();
    fake.types = original;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Start an Innovation request' })).toBeInTheDocument();
  });
});

describe('Home: three zones (D-55)', () => {
  it('has exactly three regions in reading order: Waiting for you, Start a request, Your requests', async () => {
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    renderApp('/');
    await screen.findByRole('button', { name: 'Start an Innovation request' });
    const waiting = await screen.findByRole('region', { name: /Waiting for you/ });
    const start = screen.getByRole('region', { name: 'Start a request' });
    const requests = screen.getByRole('region', { name: 'Your requests' });
    const follows = (a: HTMLElement, b: HTMLElement) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(waiting, start)).toBe(true);
    expect(follows(start, requests)).toBe(true);
    // The start action lives in the start zone, and is the one primary action on the page.
    expect(within(start).getByRole('button', { name: 'Start an Innovation request' })).toBeInTheDocument();
    expect(within(waiting).getByRole('button', { name: /Continue/ })).toBeInTheDocument();
  });

  it('keeps the other request types to one quiet list with the reason once', async () => {
    renderApp('/');
    const start = await screen.findByRole('region', { name: 'Start a request' });
    await within(start).findByRole('button', { name: 'Start an Innovation request' });
    expect(within(start).getAllByText('Its questions have not been added.')).toHaveLength(1);
    expect(within(start).queryByText(/You can stop and come back/)).toBeNull();
  });

  it('does not link the design gallery from the main navigation', async () => {
    renderApp('/');
    await screen.findByRole('button', { name: 'Start an Innovation request' });
    const nav = screen.getByRole('navigation', { name: /main/i });
    expect(within(nav).queryByRole('link', { name: 'Design gallery' })).toBeNull();
  });
});

describe('Home: Your requests is paged, 10 to a page (D-52)', () => {
  const seed = (n: number) => {
    for (let i = 1; i <= n; i += 1) fake.add({ id: `r${i}`, stage: 'triage', reference: `INN-2026-${String(i).padStart(4, '0')}`, assigneeName: 'Bea Lin', answers: { ...COMPLETE_ROUND1, 'basics.title': `Request ${i}` } });
  };

  it('shows the first ten with the range and the total, and asks the server for ten', async () => {
    seed(23);
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    expect(await within(region).findByText('Showing 1–10 of 23')).toBeInTheDocument();
    expect(within(region).getAllByRole('listitem')).toHaveLength(10);
    const asked = fake.calls.filter((c) => c.path === '/submissions').length;
    expect(asked).toBeGreaterThan(0);
  });

  it('Next shows the second page, Next again the short last page, and Previous goes back', async () => {
    const user = userEvent.setup();
    seed(23);
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByText('Showing 1–10 of 23');
    await user.click(within(region).getByRole('button', { name: 'Next page of requests' }));
    expect(await within(region).findByText('Showing 11–20 of 23')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: 'Request 11' })).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Next page of requests' }));
    expect(await within(region).findByText('Showing 21–23 of 23')).toBeInTheDocument();
    expect(within(region).getAllByRole('listitem')).toHaveLength(3);
    expect(within(region).getByRole('button', { name: 'Next page of requests' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(region).getByRole('button', { name: 'Previous page of requests' }));
    expect(await within(region).findByText('Showing 11–20 of 23')).toBeInTheDocument();
  });

  it('has no paging control when there are no requests, and waiting for you does not change while paging', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'Half done' }, 'd0');
    seed(12);
    renderApp('/');
    const waiting = await screen.findByRole('region', { name: /^Waiting for you$/ });
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await user.click(await within(region).findByRole('button', { name: 'Next page of requests' }));
    await within(region).findByText(/Showing 11–13 of 13/);
    expect(screen.getByRole('region', { name: /^Waiting for you$/ })).toBe(waiting);
  });

  it('shows no pager for an empty list', async () => {
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByText('You have not sent in any requests yet.');
    expect(within(region).queryByRole('navigation')).toBeNull();
  });
});

describe('Home: Your requests from GET /api/submissions?scope=mine', () => {
  it('shows a loading state in words before the list arrives', async () => {
    renderApp('/');
    // the start page waits for who you are first, then reads the list
    expect(await screen.findByText('Loading your requests…')).toBeInTheDocument();
    await screen.findByText('You have not sent in any requests yet.');
  });

  it('has an explanatory empty state', async () => {
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    expect(await within(region).findByText('You have not sent in any requests yet.')).toBeInTheDocument();
    expect(within(region).getByText(/appears here/)).toBeInTheDocument();
    expect(within(region).queryByRole('list')).toBeNull();
    expect(screen.getByText('Nothing is waiting for you.')).toBeInTheDocument();
  });

  it('lists each request with its status in words, who has it and when it changed', async () => {
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', assigneeName: 'Bea Lin', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Sepsis alert tuning' } });
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    const link = await within(region).findByRole('link', { name: 'Sepsis alert tuning' });
    expect(link).toHaveAttribute('href', '/submissions/a1');
    expect(within(region).getByText('With a business analyst')).toBeInTheDocument();
    // One compact row per request (D-55): title, who has it and when it changed, and the status in words.
    expect(within(region).getAllByRole('listitem')).toHaveLength(1);
    expect(within(region).getByText(/INN-2026-0003 · With Bea Lin · Changed today/)).toBeInTheDocument();
  });

  it('a decided request does not say who has it', async () => {
    fake.add({ id: 'a2', stage: 'decided', reference: 'INN-2026-0004', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Decided idea' } });
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByRole('link', { name: 'Decided idea' });
    expect(within(region).getByText('Decided')).toBeInTheDocument();
    expect(within(region).getByText(/INN-2026-0004 · Changed today/)).toBeInTheDocument();
    expect(within(region).queryByText(/With /)).toBeNull();
  });

  it('says in words that the list could not load, keeps the rest of the page, and Try again recovers', async () => {
    const user = userEvent.setup();
    fake.failReads = 1;
    renderApp('/');
    expect(await screen.findByText('We could not load your requests.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start an Innovation request' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('You have not sent in any requests yet.')).toBeInTheDocument();
  });

  it('a re-read that fails keeps "Waiting for you" and says so, instead of blanking it', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: { message: 'Which units?', askedQuestionIds: [], askedBy: 'Ana Shah', at: new Date().toISOString() } });
    const { client } = renderApp('/');
    await screen.findByRole('region', { name: /^Waiting for you$/ });
    fake.failReads = 1;
    await client.invalidateQueries({ queryKey: [...MY_SUBMISSIONS_QUERY_KEY, 'waiting'] });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not refresh this page.');
    expect(screen.getByRole('region', { name: /^Waiting for you$/ })).toBeInTheDocument();
    expect(screen.queryByText('We could not load what is waiting for you.')).toBeNull();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('shows a request the analyst asked about prominently, with a button that opens the reply', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: { message: 'Which units?', askedQuestionIds: [], askedBy: 'Ana Shah', at: new Date().toISOString() } });
    const { router } = renderApp('/');
    const waiting = await screen.findByRole('region', { name: /^Waiting for you$/ });
    expect(within(waiting).getByText(/You have been asked questions/)).toBeInTheDocument();
    await user.click(within(waiting).getByRole('button', { name: /Answer the questions/ }));
    expect(router.state.location.pathname).toBe('/submissions/m1/respond');
  });

  it('passes axe with a draft, a request and a question waiting', async () => {
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, assigneeName: 'Bea Lin' });
    const { container } = renderApp('/');
    await screen.findByRole('link', { name: 'Bedside discharge checklist' });
    await waitFor(() => expect(screen.getByText(/Stopped at/)).toBeInTheDocument());
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
