// The lists on Home (S22, D-96): each request once, a row is the title and one small line, one main (red) button, and "Show older requests".
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { MY_SUBMISSIONS_QUERY_KEY } from '../../hooks/queries/useSubmissions.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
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

const asked = { message: 'Which units?', askedQuestionIds: ['basics.beneficiaries', 'basics.title'], askedBy: 'Ana Shah', at: new Date().toISOString() };
const seed = (n: number, stage = 'triage') => {
  for (let i = 1; i <= n; i += 1)
    fake.add({ id: `r${i}`, stage, reference: `INN-2026-${String(i).padStart(4, '0')}`, assigneeName: 'Bea Lin', answers: { ...COMPLETE_ROUND1, 'basics.title': `Request ${i}` } });
};
// The one red (main) button: a button whose background is the brand red.
const isRed = (b: HTMLElement) => getComputedStyle(b).backgroundColor === 'rgb(190, 0, 0)';
const redButtons = () => screen.queryAllByRole('button').filter(isRed);
const reread = (client: { invalidateQueries: (o: { queryKey: readonly unknown[] }) => Promise<void> }) =>
  act(() => client.invalidateQueries({ queryKey: [...MY_SUBMISSIONS_QUERY_KEY, 'waiting'] }));

describe('Home: none, one and thirty requests', () => {
  it('shows a loading state in words before the list arrives', async () => {
    renderApp('/');
    expect(await screen.findByText('Loading your requests…')).toBeInTheDocument();
    await screen.findByText(/You have not sent a request yet/);
  });

  it('with no request: the list is "Your requests" and says so; nothing needs them, so Start is the one main button', async () => {
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    expect(await within(region).findByText(/You have not sent a request yet/)).toBeInTheDocument();
    expect(within(region).queryByRole('list')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Needs you' })).toBeNull();
    expect(screen.getByText('Nothing is waiting for you.')).toBeInTheDocument();
    expect(isRed(screen.getByRole('button', { name: 'Start an Innovation request' }))).toBe(true);
    expect(redButtons()).toHaveLength(1);
  });

  it('with one request: a row is its title (a link), one small line and the reference; no badge, no "With …", no "Changed"', async () => {
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', assigneeName: 'Bea Lin', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Sepsis alert tuning' } });
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    const link = await within(region).findByRole('link', { name: 'Sepsis alert tuning' });
    expect(link).toHaveAttribute('href', '/submissions/a1');
    expect(within(region).getAllByRole('listitem')).toHaveLength(1);
    expect(within(region).getByText(/^With the intake coordinator, today\. INN-2026-0003$/)).toBeInTheDocument();
    expect(within(region).queryByText(/Bea Lin|Changed|With a business analyst/)).toBeNull();
    expect(isRed(screen.getByRole('button', { name: 'Start an Innovation request' }))).toBe(true);
  });

  it('a decided request says the outcome, the body and the day, and nothing about who has it', async () => {
    fake.add({
      id: 'a2',
      stage: 'decided',
      reference: 'INN-2026-0004',
      answers: { ...COMPLETE_ROUND1, 'basics.title': 'Decided idea' },
      listExtra: { decision: { outcome: 'Approved', body: 'EAC', on: '2026-12-25' } },
    });
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByRole('link', { name: 'Decided idea' });
    expect(within(region).getByText(/^Approved by EAC on December 25(, 2026)?\./)).toBeInTheDocument();
    expect(within(region).queryByText(/With /)).toBeNull();
  });

  it('in domain review it says the counts in words and draws the bars the list sends', async () => {
    fake.add({
      id: 'a3',
      stage: 'domainReview',
      reference: 'INN-2026-0005',
      answers: { ...COMPLETE_ROUND1, 'basics.title': 'Two domains' },
      listExtra: { progress: { signedOff: 1, working: 1, waiting: 0, again: 0 } },
    });
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    expect(await within(region).findByText(/With 2 IT domains, 1 signed off\./)).toBeInTheDocument();
    expect(within(region).getByRole('img', { name: /1 signed off/ })).toBeInTheDocument();
  });

  it('a title that is long wraps and is not cut with an ellipsis', async () => {
    const title = 'A very long title for a request that should wrap on a narrow phone screen and never be cut short with dots';
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: { ...COMPLETE_ROUND1, 'basics.title': title } });
    renderApp('/');
    const link = await screen.findByRole('link', { name: title });
    expect(link.textContent).toBe(title);
    expect(link.closest('li')!.outerHTML).not.toMatch(/text-overflow|ellipsis/);
  });

  it('with 30 requests: every one appears once, ten to a page', async () => {
    const user = userEvent.setup();
    seed(30);
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    expect(await within(region).findByText('Showing 1–10 of 30')).toBeInTheDocument();
    expect(within(region).getAllByRole('listitem')).toHaveLength(10);
    const seen = new Set<string>();
    for (let page = 0; page < 3; page += 1) {
      for (const a of within(region).getAllByRole('link')) seen.add(a.textContent ?? '');
      if (page < 2) await user.click(within(region).getByRole('button', { name: 'Next page of requests' }));
    }
    expect(seen.size).toBe(30);
    expect(within(region).getByRole('button', { name: 'Next page of requests' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(region).queryByRole('button', { name: 'Show older requests' })).toBeNull();
  });
});

describe('Home: what needs the person, and the one main button', () => {
  it('a draft or a question is in "Needs you" and not again in "On its way"; the line says how many need them', async () => {
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
    renderApp('/');
    const needs = await screen.findByRole('region', { name: 'Needs you' });
    const way = await screen.findByRole('region', { name: 'On its way' });
    await within(way).findByRole('link', { name: 'Bedside discharge checklist' });
    expect(within(needs).getByText('Half done')).toBeInTheDocument();
    expect(within(way).queryByText('Half done')).toBeNull();
    expect(within(needs).getByText(/^Draft\. \d+ questions? left\.$/)).toBeInTheDocument();
    expect(within(needs).queryByText(/Stopped at/)).toBeNull();
  });

  it('the first thing that needs them is the one red button ("Answer 2 questions"); Continue and Start are quiet', async () => {
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: asked, listExtra: { questionCount: 2 } });
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    const { router } = renderApp('/');
    const needs = await screen.findByRole('region', { name: 'Needs you' });
    await screen.findByRole('button', { name: 'Start an Innovation request' });
    const answer = within(needs).getByRole('button', { name: /^Answer 2 questions/ });
    expect(answer).toHaveTextContent('Answer 2 questions');
    expect(isRed(answer)).toBe(true);
    expect(isRed(within(needs).getByRole('button', { name: /Continue/ }))).toBe(false);
    expect(isRed(screen.getByRole('button', { name: 'Start an Innovation request' }))).toBe(false);
    expect(redButtons()).toHaveLength(1);
    expect(within(needs).getByText(/^Ana Shah asked you 2 questions/)).toBeInTheDocument();
    await userEvent.setup().click(answer);
    expect(router.state.location.pathname).toBe('/submissions/m1/respond');
  });

  it('when only a message was sent, the button is "Answer"', async () => {
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: { ...asked, askedQuestionIds: [] } });
    renderApp('/');
    const needs = await screen.findByRole('region', { name: 'Needs you' });
    expect(within(needs).getByRole('button', { name: /^Answer/ })).toHaveTextContent(/^Answer$/);
  });

  it('a draft that stopped says nothing about where; Continue goes there', async () => {
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    const { router } = renderApp('/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Continue: Half done' }));
    expect(router.state.location.pathname).toBe('/submissions/d1/edit');
  });
});

describe('Home: reads that fail', () => {
  it('says in words that the list could not load, keeps Start, and Try again recovers', async () => {
    const user = userEvent.setup();
    fake.failReads = 1;
    renderApp('/');
    expect(await screen.findAllByText('We could not load your requests.')).not.toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Start an Innovation request' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);
    expect(await screen.findByText(/You have not sent a request yet/)).toBeInTheDocument();
  });

  it('a re-read that fails keeps "Needs you" and says so, instead of blanking it', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: asked });
    const { client } = renderApp('/');
    await screen.findByRole('region', { name: 'Needs you' });
    fake.failReads = 1;
    await reread(client);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not refresh this page.');
    expect(screen.getByRole('region', { name: 'Needs you' })).toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});

describe('Home: "Show older requests"', () => {
  it('reads the next 50, joins them to the first, and ends when there is no more', async () => {
    const user = userEvent.setup();
    seed(60);
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    expect(await within(region).findByText('Showing 1–10 of 50')).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: 'Show older requests' }));
    expect(await within(region).findByText('Showing 1–10 of 60')).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: 'Show older requests' })).toBeNull();
  });

  it('a failure is said, with Try again, and the first requests stay', async () => {
    const user = userEvent.setup();
    seed(60);
    renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByText('Showing 1–10 of 50');
    fake.failReads = 1;
    await user.click(within(region).getByRole('button', { name: 'Show older requests' }));
    const alert = await screen.findByText('We could not load older requests.');
    expect(within(region).getByText('Showing 1–10 of 50')).toBeInTheDocument();
    await user.click(within(alert.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(await within(region).findByText('Showing 1–10 of 60')).toBeInTheDocument();
    expect(screen.queryByText('We could not load older requests.')).toBeNull();
  });

  it('a request that moved between reads is shown once, as the first read has it, and not left in the older pages', async () => {
    const user = userEvent.setup();
    seed(60);
    const { client } = renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByText('Showing 1–10 of 50');
    await user.click(within(region).getByRole('button', { name: 'Show older requests' }));
    await within(region).findByText('Showing 1–10 of 60');
    // r55 was in the older page; now it has been asked about, and the list puts it first.
    const moved = fake.submissions.get('r55')!;
    moved.stage = 'moreInfo';
    moved.infoRequest = asked;
    fake.submissions = new Map([['r55', moved], ...[...fake.submissions].filter(([id]) => id !== 'r55')]);
    await reread(client);
    const needs = await screen.findByRole('region', { name: 'Needs you' });
    expect(within(needs).getByText('Request 55')).toBeInTheDocument();
    // The first page moved, so the older pages (which followed the old boundary) are dropped and can be read again: no stale copy, no gap.
    expect(await screen.findByText('Showing 1–10 of 49')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show older requests' })).toBeInTheDocument();
    expect(screen.getAllByText('Request 55')).toHaveLength(1);
  });

  it('a page beyond the end after a re-read becomes the last page', async () => {
    const user = userEvent.setup();
    seed(25);
    const { client } = renderApp('/');
    const region = await screen.findByRole('region', { name: 'Your requests' });
    await within(region).findByText('Showing 1–10 of 25');
    await user.click(within(region).getByRole('button', { name: 'Next page of requests' }));
    await user.click(within(region).getByRole('button', { name: 'Next page of requests' }));
    await within(region).findByText('Showing 21–25 of 25');
    for (let i = 11; i <= 20; i += 1) fake.submissions.delete(`r${i}`);
    await reread(client);
    expect(await within(region).findByText('Showing 11–15 of 15')).toBeInTheDocument();
    expect(within(region).getAllByRole('listitem')).toHaveLength(5);
  });
});

describe('Home: axe', () => {
  it('passes with a draft, a question and a request', async () => {
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1, assigneeName: 'Bea Lin' });
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: COMPLETE_ROUND1, infoRequest: asked });
    const { container } = renderApp('/');
    await screen.findByRole('link', { name: 'Bedside discharge checklist' });
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('passes with nothing, and with thirty requests', async () => {
    const { container, unmount } = renderApp('/');
    await screen.findByText(/You have not sent a request yet/);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    unmount();
    seed(30);
    const again = renderApp('/');
    await within(await screen.findByRole('region', { name: 'Your requests' })).findByText('Showing 1–10 of 30');
    expect(await axe(again.container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('a title in "On its way" is regular weight, as in the mock-up, not bold', async () => {
    seed(1);
    renderApp('/');
    const link = await screen.findByRole('link', { name: 'Request 1' });
    expect(Number(getComputedStyle(link).fontWeight)).toBeLessThanOrEqual(400);
  });
});
