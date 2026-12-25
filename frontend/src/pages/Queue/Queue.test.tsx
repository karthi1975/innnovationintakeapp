import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { ANA, BEA, FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { has, rulesFor } from '../../test/cssOf.ts';
import { resetTravel } from '../../components/motion/index.ts';
import { resetOpened } from '../../hooks/openedRow.ts';
import { recordStep, resetSteps } from '../../hooks/stepRecord.ts';
import { submissionService } from '../../services/submissionService.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
beforeEach(() => {
  resetTravel();
  resetSteps();
  resetOpened();
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const seed = (n: number, extra: (i: number) => Partial<Parameters<FakeWorkspaceApi['add']>[0]> = () => ({})) => {
  for (let i = 1; i <= n; i += 1) fake.add({ id: `r${i}`, title: `Request ${i}`, ageDays: i - 1, ...extra(i) });
};
const rowOf = async (title: string) => (await screen.findByText(title)).closest('tr')!;
const links = () => screen.getAllByRole('link', { name: /^INN-/ });

describe('landing by role (D-37)', () => {
  it('an analyst lands on the work queue as their home', async () => {
    seed(2);
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Work queue' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Home' })).toBeNull();
  });

  it('a submitter keeps the current Home, and never reads the queue', async () => {
    fake.me = { ...fake.me, roles: ['submitter'] };
    usePersonaStore.setState({ personaId: 'sam-ortiz' });
    // Home reads the submitter list; the staff fake has none, which Home says in words.
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(fake.queueReads()).toHaveLength(0);
  });

  it('a submitter who opens a workspace address gets the plain "not available to you" page, and nothing of the request is read', async () => {
    fake.add({ id: 'r1' });
    fake.me = { ...fake.me, roles: ['submitter'] };
    usePersonaStore.setState({ personaId: 'sam-ortiz' });
    renderApp('/submissions/r1/workspace');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /start page/i })).toHaveAttribute('href', '/');
    expect(fake.calls.some((c) => c.path.includes('/workspace') || c.path === '/submissions/r1')).toBe(false);
  });

  it('a request the server refuses (403) is the same plain page, not a broken screen', async () => {
    fake.add({ id: 'r1' });
    fake.forbidden = true;
    renderApp('/submissions/r1/workspace');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
  });
});

// ── the work list (ARCH-all-screens Screens 1, ADR-S1) ──

/** The screen is 1024 x 660 or more: two panes, the list beside a preview. Without it the blocks are drawn, as on a phone. */
const twoPanes = (): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: /min-width/.test(q),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
};
/** A phone or a small window: one column, blocks, no preview. (The test window matches every query by default, which is two panes.) */
const oneColumn = (): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
};
const KEPT = {
  questionId: 'host.uni',
  questionLabel: 'Hosted by the University',
  answerLabel: 'No',
  phrase: 'on our servers',
  quote: 'The data stays on our servers.',
  raisedBy: 'words' as const,
};
const FLAG = {
  id: 'f1',
  domain: 'legal',
  domainLabel: 'Legal',
  reason: 'This is not a legal matter.',
  by: { oid: 'dana-oid', name: 'Dana Cole' },
  at: '2026-01-02T00:00:00.000Z',
  status: 'open' as const,
};
const dom = (domain: string, label: string, state: 'signedOff' | 'working' | 'waiting' | 'again') => ({ domain, label, state, since: '2026-01-01T09:00:00.000Z' });

/** Two that need Bea (the older first) and one that waits on two domains. */
const work = () => {
  fake.add({ id: 'c1', title: 'Scribe pilot', ageDays: 9, work: { why: { kind: 'conflict' } }, keptChecks: [KEPT] });
  fake.add({ id: 't1', title: 'Portal refresh', ageDays: 4 });
  fake.add({
    id: 'w1',
    title: 'Lab results feed',
    stage: 'domainReview',
    ageDays: 6,
    work: { why: { kind: 'waitingDomains' }, domains: [dom('security', 'Security', 'waiting'), dom('data', 'Data', 'working'), dom('legal', 'Legal', 'signedOff')] },
  });
};
const open = (id: string) => screen.findByRole('link', { name: new RegExp(`^INN-2026-000${id} `) });

describe('Queue: the work list', () => {
  beforeEach(oneColumn);

  it('has the title "Work queue", one line under it from the data, and fixed words in the tab title', async () => {
    work();
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Work queue' })).toBeInTheDocument();
    expect(await screen.findByText('2 need you, 1 waits for others')).toBeInTheDocument();
    expect(document.title).toMatch(/^(\[MOCK\] )?Work queue · /);
    expect(document.title).not.toMatch(/Scribe|Portal|Lab results/);
    expect(fake.workReads()).toHaveLength(1);
    expect(fake.pageReads().filter((c) => c.path.includes('/stages/'))).toHaveLength(0);
  });

  it('says the line in the singular too', async () => {
    fake.add({ id: 'a', title: 'Only one' });
    renderApp('/');
    expect(await screen.findByText('1 needs you, 0 wait for others')).toBeInTheDocument();
  });

  it('draws the two groups, oldest first, one link per request, and who a wait is for', async () => {
    work();
    renderApp('/');
    expect((await screen.findAllByRole('heading', { level: 2 })).map((h) => h.textContent)).toEqual(['Needs you 2', 'Waiting on others 1']);
    const needs = within(screen.getByRole('region', { name: 'Needs you' }));
    const names = needs.getAllByRole('link').map((a) => a.textContent ?? '');
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(/^INN-2026-0001 Scribe pilot/);
    expect(names[1]).toMatch(/^INN-2026-0002 Portal refresh/);
    expect(needs.getByText('The answer and the text disagree')).toBeInTheDocument();
    expect(needs.getByText('Choose who reviews it')).toBeInTheDocument();
    const waiting = within(screen.getByRole('region', { name: 'Waiting on others' }));
    expect(waiting.getByText('Waiting for Security and Data, 6 days')).toBeInTheDocument();
    expect(waiting.getByRole('img', { name: '3 IT domains: 1 signed off, 1 working on it, 1 waiting' })).toBeInTheDocument();
    expect(screen.queryByText(/\blate\b|overdue/i)).toBeNull();
  });

  it('on a narrow screen pressing a block opens the request, and no preview is drawn', async () => {
    work();
    const { router } = renderApp('/');
    await open('2');
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
    expect(fake.calls.some((c) => c.path.endsWith('/t1/workspace'))).toBe(false);
    await userEvent.setup().click(await open('2'));
    expect(router.state.location.pathname).toBe('/submissions/t1/workspace');
  });

  it('a request that waits for the governance body opens its governance page', async () => {
    fake.add({ id: 'g1', title: 'Kiosk', stage: 'domainReview', work: { why: { kind: 'waitingGovernance', body: 'EAC' } } });
    const { router } = renderApp('/');
    await userEvent.setup().click(await open('1'));
    expect(router.state.location.pathname).toBe('/submissions/g1/governance');
  });

  it('passes axe, as blocks and as two panes', async () => {
    work();
    const a = renderApp('/');
    await open('1');
    expect(await axe(a.container, noContrast)).toHaveNoViolations();
    a.unmount();
    twoPanes();
    const b = renderApp('/');
    await screen.findByRole('button', { name: 'Assign to me' });
    expect(await axe(b.container, noContrast)).toHaveNoViolations();
  });
});

describe('Queue: the preview (two panes)', () => {
  beforeEach(twoPanes);

  it('shows the first request that needs you, with the words that disagree marked, and one strong button: the next step', async () => {
    work();
    const { router } = renderApp('/');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(within(preview).getByRole('heading', { level: 3, name: 'INN-2026-0001 Scribe pilot' })).toBeInTheDocument();
    expect(await within(preview).findByText('Hosted by the University')).toBeInTheDocument();
    const marks = within(preview)
      .getAllByText(/^(No|The data stays on our servers\.)$/)
      .filter((e) => e.tagName === 'MARK');
    expect(marks.map((m) => m.textContent)).toEqual(['No', 'The data stays on our servers.']);
    const next = within(preview).getByRole('button', { name: 'Settle it' });
    await userEvent.setup().click(next);
    expect(router.state.location.pathname).toBe('/submissions/c1/workspace');
  });

  it('says the step in words for each reason', async () => {
    fake.add({ id: 'a', title: 'A', ageDays: 9, work: { why: { kind: 'flag', domain: 'legal', label: 'Legal' } }, flags: [FLAG] });
    fake.add({ id: 'b', title: 'B', ageDays: 8, work: { why: { kind: 'chooseReviewers', answered: true } } });
    fake.add({ id: 'c', title: 'C', ageDays: 7, work: { why: { kind: 'chooseBody' } } });
    fake.add({ id: 'd', title: 'D', ageDays: 6, work: { why: { kind: 'assessment' } } });
    fake.add({ id: 'e', title: 'E', stage: 'domainReview', ageDays: 5, work: { why: { kind: 'waitingGovernance', body: 'EAC' } } });
    fake.add({ id: 'f', title: 'F', stage: 'moreInfo', ageDays: 4 });
    renderApp('/');
    const user = userEvent.setup();
    const step = async (n: string, name: string) => {
      (await open(n)).focus();
      expect(await screen.findByRole('button', { name })).toBeInTheDocument();
    };
    await step('1', 'Settle it');
    expect(await screen.findByText('Dana Cole, Legal')).toBeInTheDocument();
    expect(await screen.findByText('“This is not a legal matter.”')).toBeInTheDocument();
    await step('2', 'Decide where');
    await step('3', 'Send to governance');
    await step('4', 'Open the request');
    await step('5', 'Record the decision');
    await step('6', 'Open the request');
    await user.click(screen.getByRole('button', { name: 'Open the request' }));
  });

  it('selects with the keys: Down moves to the next request and the preview follows; Enter opens it', async () => {
    work();
    const { router } = renderApp('/');
    const user = userEvent.setup();
    (await open('1')).focus();
    await user.keyboard('{ArrowDown}');
    expect(await open('2')).toHaveFocus();
    expect(await screen.findByRole('heading', { level: 3, name: 'INN-2026-0002 Portal refresh' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^INN-2026-0002/ })).toHaveAttribute('aria-current', 'true');
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe('/submissions/t1/workspace');
  });

  it('keeps the selected row in the address, so coming back from the next step selects the same row', async () => {
    work();
    const { router } = renderApp('/');
    const user = userEvent.setup();
    (await open('2')).focus();
    await screen.findByRole('heading', { level: 3, name: 'INN-2026-0002 Portal refresh' });
    expect(router.state.location.search).toBe('?sel=t1');
    await user.click(screen.getByRole('button', { name: 'Decide where' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/t1/workspace'));
    await router.navigate(-1);
    expect(await screen.findByRole('link', { name: /^INN-2026-0002 / })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('heading', { level: 3, name: 'INN-2026-0002 Portal refresh' })).toBeInTheDocument();
  });

  it('shows who has each IT domain and how long, for a request that waits', async () => {
    work();
    renderApp('/');
    (await open('3')).focus();
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText('Security')).toBeInTheDocument();
    expect(within(preview).getByText('Legal')).toBeInTheDocument();
    expect(within(preview).getByRole('button', { name: 'Open the request' })).toBeInTheDocument();
  });

  it('says in words when the preview could not be read, and the request still opens', async () => {
    work();
    fake.failView = 1;
    renderApp('/');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText('We could not read this request here.')).toBeInTheDocument();
    expect(within(preview).getByRole('button', { name: 'Settle it' })).toBeInTheDocument();
  });
});

describe('Queue: Assign to me (two panes)', () => {
  beforeEach(twoPanes);

  it('is quiet, assigns with one write, says so in a done note with Undo, and Undo puts it back as it was', async () => {
    const user = userEvent.setup();
    work();
    renderApp('/');
    const assign = await screen.findByRole('button', { name: 'Assign to me' });
    await user.click(assign);
    const note = await screen.findByText(/Assigned to you\./);
    expect(note.closest('[tabindex="-1"]')).toHaveFocus();
    expect(fake.writes()).toHaveLength(1);
    expect(fake.writes()[0]).toMatchObject({ method: 'PUT', path: '/submissions/c1/assignee', body: { oid: BEA.oid, expectedVersion: 3 } });
    expect(screen.queryByRole('button', { name: 'Assign to me' })).toBeNull();
    expect(fake.workReads()).toHaveLength(1);
    await user.click(within(note.closest('[tabindex="-1"]') as HTMLElement).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fake.records.get('c1')?.assignee).toBeUndefined());
    expect(fake.writes()[1]).toMatchObject({ method: 'PUT', path: '/submissions/c1/assignee', body: { oid: null, expectedVersion: 4 } });
    expect(await screen.findByRole('button', { name: 'Assign to me' })).toHaveFocus();
    expect(screen.queryByText(/Assigned to you\./)).toBeNull();
  });

  it("the preview says who has the request; a colleague's is taken over by name, and Undo gives it back to them", async () => {
    const user = userEvent.setup();
    fake.add({ id: 'c1', title: 'Held by Ana', assignee: ANA });
    renderApp('/');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(within(preview).getByText('Assigned to Ana Shah')).toBeInTheDocument();
    // the button says what it does; nothing here says "Assign to me" for somebody else's request
    expect(screen.queryByRole('button', { name: 'Assign to me' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Take over from Ana Shah' }));
    expect(fake.records.get('c1')?.assignee).toMatchObject({ oid: BEA.oid });
    expect(await screen.findByText('Taken over from Ana Shah.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fake.records.get('c1')?.assignee).toMatchObject({ oid: ANA.oid, name: ANA.name }));
    expect(await within(preview).findByText('Assigned to Ana Shah')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Take over from Ana Shah' })).toBeInTheDocument();
  });

  it('the preview says "Not assigned" for a request nobody has', async () => {
    work();
    renderApp('/');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(within(preview).getByText('Not assigned')).toBeInTheDocument();
  });

  it('a failed write says so and changes nothing', async () => {
    const user = userEvent.setup();
    work();
    fake.failAssign = 'server';
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Assign to me' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('INN-2026-0001 was not assigned to you.');
    expect(alert).toHaveTextContent('Nothing changed.');
    expect(fake.records.get('c1')?.assignee).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Assign to me' })).toBeInTheDocument();
    expect(screen.queryByText(/Assigned to you\./)).toBeNull();
  });

  it('a request that changed meanwhile (409) says so, changes nothing and reads the list again', async () => {
    const user = userEvent.setup();
    work();
    fake.failAssign = 'conflict';
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Assign to me' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Somebody changed it first/);
    await waitFor(() => expect(fake.workReads()).toHaveLength(2));
    expect(fake.records.get('c1')?.assignee).toBeUndefined();
  });

  it('a request that is already mine offers no Assign', async () => {
    fake.add({ id: 'c1', title: 'Mine', assignee: BEA });
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Decide where' })).toBeInTheDocument();
    expect(screen.getByText('Assigned to you')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Assign to me' })).toBeNull();
  });
});

describe('Queue: a newer list never moves what a reader is reading', () => {
  it('keeps the rows, says "1 new. Show it.", and shows the new one only when asked', async () => {
    const user = userEvent.setup();
    work();
    const { client } = renderApp('/');
    await open('1');
    fake.add({ id: 'n1', title: 'Arrived later', ageDays: 1 });
    await client.invalidateQueries({ queryKey: ['queue', 'innovation', 'work'] });
    expect(await screen.findByText(/1 new\./)).toBeInTheDocument();
    expect(screen.queryByText('Arrived later')).toBeNull();
    expect(screen.getAllByRole('link', { name: /^INN-/ })).toHaveLength(3);
    expect(screen.getByText('2 need you, 1 waits for others')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show it.' }));
    expect(await screen.findByText('Arrived later')).toBeInTheDocument();
    expect(screen.getByText('3 need you, 1 waits for others')).toBeInTheDocument();
    expect(screen.queryByText(/1 new\./)).toBeNull();
    // the button that was pressed is gone: focus goes to the first new row, not to the page
    await waitFor(() => expect(screen.getByRole('link', { name: /Arrived later/ })).toHaveFocus());
  });

  it('a request that left the list stays on screen, the line says "The list has changed. Show it.", and the row still opens', async () => {
    const user = userEvent.setup();
    work();
    const { client, router } = renderApp('/');
    await open('2');
    fake.records.delete('t1');
    fake.queue.splice(
      fake.queue.findIndex((i) => i.id === 't1'),
      1,
    );
    await client.invalidateQueries({ queryKey: ['queue', 'innovation', 'work'] });
    expect(await screen.findByText(/The list has changed\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^INN-2026-0002 / })).toBeInTheDocument();
    expect(screen.queryByText(/new\./)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Show it.' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: /^INN-2026-0002 / })).toBeNull());
    expect(screen.queryByText(/The list has changed\./)).toBeNull();
    expect(router.state.location.pathname).toBe('/');
    // the row that changed is gone: focus goes to the list's heading, not to the page
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: /^Needs you/ })).toHaveFocus());
  });

  it('a request whose reason changed keeps its row; the line says the list changed; the stale row opens where the request is now', async () => {
    const user = userEvent.setup();
    work();
    const { client, router } = renderApp('/');
    await open('1');
    fake.records.get('c1')!.work = { why: { kind: 'waitingGovernance', body: 'EAC' }, group: 'waiting' };
    await client.invalidateQueries({ queryKey: ['queue', 'innovation', 'work'] });
    expect(await screen.findByText(/The list has changed\./)).toBeInTheDocument();
    // still where it was, with its old words
    expect(screen.getByRole('link', { name: /^INN-2026-0001 / })).toBeInTheDocument();
    expect(screen.getAllByText('The answer and the text disagree').length).toBeGreaterThan(0);
    await user.click(await open('1'));
    expect(router.state.location.pathname).toBe('/submissions/c1/governance');
  });

  it('new ones and changes together say the list has changed', async () => {
    work();
    const { client } = renderApp('/');
    await open('1');
    fake.add({ id: 'n1', title: 'Arrived later', ageDays: 1 });
    fake.records.get('t1')!.work = { why: { kind: 'chooseBody' } };
    await client.invalidateQueries({ queryKey: ['queue', 'innovation', 'work'] });
    expect(await screen.findByText(/The list has changed\./)).toBeInTheDocument();
    expect(screen.queryByText('Arrived later')).toBeNull();
  });
});

describe('Queue: from the list to the request and back (moments 1 and 2)', () => {
  it('the request page has its heading from the list before it has read anything, the tab names it by number, and focus is on the heading', async () => {
    const user = userEvent.setup();
    work();
    let release!: () => void;
    renderApp('/');
    await open('1');
    fake.hold = new Promise<void>((r) => (release = r));
    await user.click(await open('1'));
    const heading = await screen.findByRole('heading', { level: 1, name: 'INN-2026-0001 Scribe pilot' });
    expect(screen.getByText('Loading the request…')).toBeInTheDocument();
    expect(heading).toHaveFocus();
    expect(document.title).toMatch(/^(\[MOCK\] )?INN-2026-0001 Request · /);
    expect(document.title).not.toMatch(/Scribe/);
    release();
    await waitFor(() => expect(screen.queryByText('Loading the request…')).toBeNull());
    expect(screen.getByRole('heading', { level: 1, name: /^INN-2026-0001 / })).toHaveFocus();
    expect(document.title).toMatch(/^(\[MOCK\] )?INN-2026-0001 Request · /);
    expect(document.title).not.toMatch(/Scribe|Bedside/);
  });

  it('the person\'s own step, seen when they come back, is simply shown: no "list has changed" line, and the row slides', async () => {
    const user = userEvent.setup();
    const animate = vi.fn(() => ({ onfinish: null, cancel: () => {} }));
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: /min-width/.test(q),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    }));
    Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true, writable: true });
    // jsdom has no layout: a row's place is its place among the marked rows.
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = Array.from(document.querySelectorAll('[data-moving-row]')).indexOf(this) * 40;
      return { top, left: 0, bottom: top + 40, right: 100, width: 100, height: 40, x: 0, y: top, toJSON: () => ({}) };
    });
    try {
      work();
      const { router } = renderApp('/');
      await user.click(await open('2'));
      await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/t1/workspace'));
      // the step, really done: the server answers with the version the request is now at
      const rec = fake.records.get('t1')!;
      await submissionService.transition('t1', { transitionId: 'startAssessment', expectedVersion: rec.version });
      rec.work = { why: { kind: 'waitingGovernance', body: 'EAC' }, group: 'waiting' };
      await router.navigate(-1);
      await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Needs you 1' })).toBeInTheDocument());
      expect(screen.getByRole('heading', { level: 2, name: 'Waiting on others 2' })).toBeInTheDocument();
      expect(screen.queryByText(/The list has changed/)).toBeNull();
      expect(screen.queryByText(/new\./)).toBeNull();
      expect(animate).toHaveBeenCalled();
      expect(
        (animate.mock.calls as unknown as [Keyframe[], KeyframeAnimationOptions][]).every(
          ([frames, o]) => frames.every((f) => Object.keys(f).every((k) => k === 'transform')) && o.duration === 240,
        ),
      ).toBe(true);
    } finally {
      rect.mockRestore();
      delete (Element.prototype as { animate?: unknown }).animate;
    }
  });

  it('somebody else changing the request the person opened last is not their step: no step was done, so the list says it changed', async () => {
    const user = userEvent.setup();
    work();
    const { router } = renderApp('/');
    await user.click(await open('2'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/t1/workspace'));
    const rec = fake.records.get('t1')!;
    rec.version += 1;
    rec.work = { why: { kind: 'waitingGovernance', body: 'EAC' }, group: 'waiting' };
    await router.navigate(-1);
    expect(await screen.findByText(/The list has changed\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Needs you 2' })).toBeInTheDocument();
  });

  it('a step was done, but somebody else changed the request after it: another version, so the list says it changed', async () => {
    const user = userEvent.setup();
    work();
    const { router } = renderApp('/');
    await user.click(await open('2'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/t1/workspace'));
    const rec = fake.records.get('t1')!;
    await submissionService.transition('t1', { transitionId: 'startAssessment', expectedVersion: rec.version });
    fake.externalEdit('t1');
    rec.work = { why: { kind: 'waitingGovernance', body: 'EAC' }, group: 'waiting' };
    await router.navigate(-1);
    expect(await screen.findByText(/The list has changed\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Needs you 2' })).toBeInTheDocument();
  });

  it('a request the person\'s own step brought back to the list (an undo) arrives without a word, and one nobody stepped on is "new"', async () => {
    const user = userEvent.setup();
    work();
    fake.add({ id: 'b1', title: 'Back again', stage: 'draft' });
    const { router, client } = renderApp('/');
    await screen.findByRole('link', { name: /^INN-2026-0002 / });
    await router.navigate('/submissions/t1/workspace');
    await screen.findByRole('heading', { level: 1, name: /^INN-2026-0002 / });
    const rec = fake.records.get('b1')!;
    rec.stage = 'triage';
    recordStep('b1', rec.version);
    await router.navigate('/');
    await waitFor(() => expect(screen.getByText('Back again')).toBeInTheDocument());
    expect(screen.queryByText(/ new\./)).toBeNull();
    // somebody else's arrival: nothing on record
    fake.add({ id: 'n1', title: 'Somebody else added', stage: 'triage' });
    await client.invalidateQueries({ queryKey: ['queue', 'innovation', 'work'] });
    expect(await screen.findByText(/1 new\./)).toBeInTheDocument();
    void user;
  });

  const asked = () => {
    let release!: () => void;
    fake.holdQueue = new Promise<void>((r) => (release = r));
    return () => {
      fake.holdQueue = null;
      release();
    };
  };
  const linkOf = (id: string) => screen.getByRole('link', { name: new RegExp(`^INN-2026-000${id} `) });

  it('a choice made while the re-read is still coming is never overwritten by what arrives later', async () => {
    const user = userEvent.setup();
    twoPanes();
    work();
    renderApp('/');
    await user.click(await open('3'));
    await screen.findByRole('heading', { level: 1, name: /\d{4}-\d{4}/ }); // the request page has loaded (its one line under the title no longer says "Submitted by")
    const letGo = asked();
    await user.click(screen.getByRole('link', { name: /^‹ Work queue/ }));
    await waitFor(() => expect(linkOf('3')).toHaveAttribute('aria-current', 'true'));
    await user.keyboard('{Tab}');
    await act(async () => linkOf('2').focus());
    await waitFor(() => expect(linkOf('2')).toHaveAttribute('aria-current', 'true'));
    letGo();
    await waitFor(() => expect(fake.queueReads().length).toBeGreaterThan(1));
    await new Promise((r) => setTimeout(r, 300));
    expect(linkOf('2')).toHaveAttribute('aria-current', 'true');
    expect(linkOf('3')).not.toHaveAttribute('aria-current', 'true');
    expect(linkOf('2')).toHaveFocus();
    expect(within(screen.getByRole('region', { name: 'Preview' })).getByText(/Portal refresh/)).toBeInTheDocument();
  });

  it('a press on another row right after the way back is the choice, and stays so', async () => {
    const user = userEvent.setup();
    twoPanes();
    work();
    renderApp('/');
    await user.click(await open('3'));
    await screen.findByRole('heading', { level: 1, name: /\d{4}-\d{4}/ }); // the request page has loaded (its one line under the title no longer says "Submitted by")
    await user.click(screen.getByRole('link', { name: /^‹ Work queue/ }));
    const other = await open('2');
    // at once: the list has just been drawn, nothing has settled
    fireEvent.pointerDown(other.closest('tr')!.querySelector('td')!);
    fireEvent.click(other.closest('tr')!.querySelector('td')!);
    for (const ms of [0, 50, 150, 400]) {
      await new Promise((r) => setTimeout(r, ms));
      expect(linkOf('2')).toHaveAttribute('aria-current', 'true');
    }
    expect(linkOf('3')).not.toHaveAttribute('aria-current', 'true');
  });

  it('more than five minutes on a request (the cached list is gone): the way back still selects the row opened and focuses it', async () => {
    const user = userEvent.setup();
    twoPanes();
    work();
    const { client } = renderApp('/');
    await user.click(await open('3'));
    await screen.findByRole('heading', { level: 1, name: /\d{4}-\d{4}/ }); // the request page has loaded (its one line under the title no longer says "Submitted by")
    client.removeQueries({ queryKey: ['queue'] });
    await user.click(screen.getByRole('link', { name: /^‹ Work queue/ }));
    const row = await open('3');
    await waitFor(() => expect(row).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(row).toHaveFocus());
  });

  it('the request behind the strong button changes by itself: focus leaves the button for the newly selected row', async () => {
    const user = userEvent.setup();
    twoPanes();
    work();
    const { client } = renderApp('/');
    const row = await open('2');
    // the row is selected (not opened) by a press on its cell
    const cell = row.closest('tr')!.querySelector('td')!;
    await user.click(cell);
    const preview = screen.getByRole('region', { name: 'Preview' });
    const button = within(preview).getAllByRole('button')[0]!;
    button.focus();
    expect(button).toHaveFocus();
    // the person's own step (slow answer) takes the selected request off the list while focus is on the strong button
    const goneId = row.getAttribute('data-request-id')!;
    fake.queue.splice(
      fake.queue.findIndex((i) => i.id === goneId),
      1,
    );
    fake.records.delete(goneId);
    recordStep(goneId, 99);
    await client.invalidateQueries({ queryKey: ['queue'] });
    await waitFor(() => expect(screen.queryByRole('link', { name: /^INN-2026-0002 / })).toBeNull());
    await waitFor(() => expect(document.activeElement).not.toBe(button));
    expect(preview.contains(document.activeElement)).toBe(false);
    expect(document.activeElement?.tagName).not.toBe('BODY');
  });

  it('first visit with a slow list: focus on the title stays there when the rows arrive', async () => {
    twoPanes();
    work();
    const letGo = asked();
    renderApp('/');
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Work queue' });
    h1.tabIndex = -1;
    h1.focus();
    letGo();
    await open('2');
    await new Promise((r) => setTimeout(r, 200));
    expect(h1).toHaveFocus();
  });

  it('after the way back the focused row, the selected row and the preview are one request', async () => {
    const user = userEvent.setup();
    twoPanes();
    work();
    renderApp('/');
    await user.click(await open('3'));
    await screen.findByRole('heading', { level: 1, name: /\d{4}-\d{4}/ }); // the request page has loaded (its one line under the title no longer says "Submitted by")
    await user.click(screen.getByRole('link', { name: /^‹ Work queue/ }));
    await waitFor(() => expect(linkOf('3')).toHaveFocus());
    await new Promise((r) => setTimeout(r, 300));
    const current = screen.getAllByRole('link', { name: /^INN-/ }).filter((l) => l.getAttribute('aria-current') === 'true');
    expect(current).toEqual([document.activeElement]);
    expect(within(screen.getByRole('region', { name: 'Preview' })).getByText(/Lab results feed/)).toBeInTheDocument();
  });

  it('a row opened and then left by the menu is not remembered: the next visit to the list starts where a first visit does', async () => {
    const user = userEvent.setup();
    twoPanes();
    work();
    renderApp('/');
    await user.click(await open('3'));
    await screen.findByRole('heading', { level: 1, name: /\d{4}-\d{4}/ }); // the request page has loaded (its one line under the title no longer says "Submitted by")
    await user.click(screen.getByRole('link', { name: 'My requests' }));
    await screen.findByRole('heading', { level: 1, name: 'Home' });
    await user.click(screen.getByRole('link', { name: 'Work queue' }));
    await open('3');
    await new Promise((r) => setTimeout(r, 300));
    expect(linkOf('3')).not.toHaveFocus();
    expect(linkOf('3')).not.toHaveAttribute('aria-current', 'true');
  });

  it('back by the link: the row the person came from is selected again and has focus', async () => {
    const user = userEvent.setup();
    work();
    const { router } = renderApp('/');
    await user.click(await open('3'));
    await screen.findByRole('heading', { level: 1, name: /\d{4}-\d{4}/ }); // the request page has loaded (its one line under the title no longer says "Submitted by")
    await user.click(screen.getByRole('link', { name: /^‹ Work queue/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    const row = await open('3');
    await waitFor(() => expect(row).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(row).toHaveFocus());
    expect(screen.getAllByRole('link', { name: /^INN-/ }).filter((l) => l.getAttribute('aria-current') === 'true')).toHaveLength(1);
  });

  it('back by the browser: the same row, selected and focused, whatever the address says', async () => {
    const user = userEvent.setup();
    work();
    const { router } = renderApp('/');
    await user.click(await open('2'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/t1/workspace'));
    await router.navigate('/');
    const row = await open('2');
    await waitFor(() => expect(row).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(row).toHaveFocus());
  });

  it('a step that moved the row to the other group: it is found in its new place, selected and focused', async () => {
    const user = userEvent.setup();
    work();
    renderApp('/');
    await user.click(await open('2'));
    const rec = fake.records.get('t1')!;
    await submissionService.transition('t1', { transitionId: 'startAssessment', expectedVersion: rec.version });
    rec.work = { why: { kind: 'waitingGovernance', body: 'EAC' }, group: 'waiting' };
    await screen.findByRole('heading', { level: 1, name: /\d{4}-\d{4}/ }); // the request page has loaded (its one line under the title no longer says "Submitted by")
    await user.click(screen.getByRole('link', { name: /^‹ Work queue/ }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Needs you 1' })).toBeInTheDocument());
    const row = await open('2');
    await waitFor(() => expect(row).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(row).toHaveFocus());
  });

  it('a request that left the list: the next row is selected and focused', async () => {
    const user = userEvent.setup();
    work();
    renderApp('/');
    await user.click(await open('2'));
    fake.records.delete('t1');
    fake.queue.splice(
      fake.queue.findIndex((i) => i.id === 't1'),
      1,
    );
    recordStep('t1', 99);
    await screen.findByRole('heading', { level: 1, name: /\d{4}-\d{4}/ }); // the request page has loaded (its one line under the title no longer says "Submitted by")
    await user.click(screen.getByRole('link', { name: /^‹ Work queue/ }));
    const next = await open('3');
    await waitFor(() => expect(next).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(next).toHaveFocus());
  });

  it('a change to a request the person did not open still waits behind the line', async () => {
    const user = userEvent.setup();
    work();
    const { client, router } = renderApp('/');
    await user.click(await open('2'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/t1/workspace'));
    fake.records.get('c1')!.work = { why: { kind: 'waitingGovernance', body: 'EAC' }, group: 'waiting' };
    await router.navigate(-1);
    await client.invalidateQueries({ queryKey: ['queue', 'innovation', 'work'] });
    expect(await screen.findByText(/The list has changed\./)).toBeInTheDocument();
  });
});

describe('Queue: every state of the screen', () => {
  it('says "Loading the queue…" while it reads', async () => {
    work();
    renderApp('/');
    expect(await screen.findByText('Loading the queue…')).toBeInTheDocument();
    await open('1');
    expect(screen.queryByText('Loading the queue…')).toBeNull();
  });

  it('says it could not read, keeps what the person did safe, and Try again reads it again', async () => {
    const user = userEvent.setup();
    work();
    fake.failWork = 1;
    renderApp('/');
    expect(await screen.findByText('We could not load the queue.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Check your connection. Nothing you did was lost.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await open('1');
    expect(screen.queryByText('We could not load the queue.')).toBeNull();
  });

  it('a failed re-read keeps the page and says so above it', async () => {
    const user = userEvent.setup();
    work();
    const { client } = renderApp('/');
    await open('1');
    fake.failWork = 1;
    await client.invalidateQueries({ queryKey: ['queue', 'innovation', 'work'] });
    expect(await screen.findByText('We could not refresh this page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^INN-2026-0001 / })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText('We could not refresh this page.')).toBeNull());
  });

  it('says in words when nothing is waiting, and for each empty group', async () => {
    const a = renderApp('/');
    expect(await screen.findByText('Nothing is waiting. New requests that need you appear here.')).toBeInTheDocument();
    expect(screen.queryByText(/need you,/)).toBeNull();
    a.unmount();
    fake.add({ id: 'w', title: 'Only waiting', stage: 'moreInfo' });
    renderApp('/');
    expect(await screen.findByText('Nothing needs you right now.')).toBeInTheDocument();
  });

  it('"Only mine" asks the server for mine, says so with aria-pressed, and has its own empty words', async () => {
    const user = userEvent.setup();
    work();
    fake.records.get('t1')!.assignee = BEA;
    renderApp('/');
    await open('1');
    const only = screen.getByRole('button', { name: 'Only mine' });
    expect(only).toHaveAttribute('aria-pressed', 'false');
    await user.click(only);
    await waitFor(() => expect(screen.queryByRole('link', { name: /^INN-2026-0001 / })).toBeNull());
    expect(fake.workReads().at(-1)?.params).toMatchObject({ assignedToMe: true });
    expect(screen.getByRole('link', { name: /^INN-2026-0002 / })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Only mine' })).toHaveAttribute('aria-pressed', 'true');
    // on is seen as well as heard: a tick before the words, and none when it is off
    expect(screen.getByRole('button', { name: 'Only mine' }).querySelector('svg')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Only mine' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Only mine' })).toHaveAttribute('aria-pressed', 'false'));
    expect(screen.getByRole('button', { name: 'Only mine' }).querySelector('svg')).toBeNull();
  });

  it('with "Only mine" on, an empty group says so for what is shown: "None of yours ..."', async () => {
    const user = userEvent.setup();
    work();
    // only the conflict request is mine: it needs me, and nothing of mine waits for others
    fake.records.get('c1')!.assignee = BEA;
    renderApp('/');
    await open('1');
    expect(screen.queryByText('None of yours waits for others.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Only mine' }));
    expect(await screen.findByText('None of yours waits for others.')).toBeInTheDocument();
    expect(screen.queryByText(/Nobody else is holding/)).toBeNull();
  });

  it('says in its own words when nothing is assigned to you', async () => {
    const user = userEvent.setup();
    work();
    renderApp('/');
    await open('1');
    await user.click(screen.getByRole('button', { name: 'Only mine' }));
    expect(await screen.findByText('Nothing assigned to you is waiting.')).toBeInTheDocument();
    expect(screen.queryByText(/need you,/)).toBeNull();
  });

  it('says "Showing the 200 oldest." when the server cut the list', async () => {
    work();
    fake.workCap = 2;
    renderApp('/');
    expect(await screen.findByText('Showing the 200 oldest.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^INN-/ })).toHaveLength(2);
  });

  it('the chosen type tab keeps its red edge when it is hovered or pressed', async () => {
    work();
    fake.types = [...fake.types, { id: 'other', label: 'Other', description: '', referencePrefix: 'OTH', order: 2, publishedVersion: 1, startable: true, aiDraft: false }];
    renderApp('/');
    await open('1');
    const tab = screen.getByRole('button', { name: 'Innovation' });
    expect(tab).toHaveAttribute('aria-current', 'true');
    const edge = (state: string) => rulesFor(tab).some((r) => r.selector.includes(state) && /border-top-color:\s*(rgb\(190, 0, 0\)|#be0000)/i.test(r.css));
    expect(edge(':hover')).toBe(true);
    expect(edge(':active')).toBe(true);
  });

  it('offers a type switch when there are two, and reads the other type', async () => {
    const user = userEvent.setup();
    work();
    fake.types = [...fake.types, { id: 'other', label: 'Other', description: '', referencePrefix: 'OTH', order: 2, publishedVersion: 1, startable: true, aiDraft: false }];
    renderApp('/');
    await open('1');
    await user.click(screen.getByRole('button', { name: 'Other' }));
    await waitFor(() => expect(fake.workReads().at(-1)?.path).toBe('/queues/other/work'));
  });
});

/**
 * The old stage list. A server that has no work list answers 404 on the route, and the page then shows one stage at a time, as before.
 * These tests are the old ones; they read the tabs per stage, which the work list does not have.
 */
describe('Queue: when the server has no work list', () => {
  beforeEach(() => {
    fake.workList = 'missing';
  });

  describe('Queue: age and what needs attention read naturally (W2)', () => {
    it('says age as a person would, with the exact date as a tooltip', async () => {
      seed(5, (i) => ({ ageDays: [0, 3, 40, 339, 400][i - 1]! }));
      renderApp('/');
      expect(within(await rowOf('Request 1')).getByText('Today')).toBeInTheDocument();
      expect(within(await rowOf('Request 2')).getByText('3 days')).toBeInTheDocument();
      expect(within(await rowOf('Request 3')).getByText('5 weeks')).toBeInTheDocument();
      const months = within(await rowOf('Request 4')).getByText('11 months');
      expect(months).toBeInTheDocument();
      expect(months).toHaveAttribute('title', expect.stringMatching(/January 5, 2026/));
      expect(within(await rowOf('Request 5')).getByText('1 year')).toBeInTheDocument();
      expect(screen.queryByText('339 days')).toBeNull();
    });

    it('names the stage for a request that waits for you, instead of "Waiting for you" on every row', async () => {
      fake.add({ id: 't1', title: 'Triage mine', assignee: BEA });
      fake.add({ id: 't2', title: 'Triage unassigned' });
      fake.add({ id: 't3', title: 'Triage hers', assignee: ANA });
      fake.add({ id: 'a1', title: 'Assess mine', stage: 'assessment', assignee: BEA });
      fake.add({ id: 'm1', title: 'Asked submitter', stage: 'moreInfo', attention: 'Waiting for the person who submitted it' });
      renderApp('/');
      expect(within(await rowOf('Triage mine')).getByText('New — needs triage')).toBeInTheDocument();
      expect(within(await rowOf('Triage unassigned')).getByText('Unassigned')).toBeInTheDocument();
      expect(within(await rowOf('Triage hers')).getByText('Assigned to Ana Shah')).toBeInTheDocument();
      expect(screen.queryByText('Waiting for you')).toBeNull();
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /Being assessed/ }));
      expect(within(await rowOf('Assess mine')).getByText('Assessment in progress')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /Waiting for the submitter/ }));
      expect(within(await rowOf('Asked submitter')).getByText('Waiting for the submitter')).toBeInTheDocument();
    });
  });

  describe('Queue: the list', () => {
    it('shows reference, title, submitter, age in words, assignee and what needs attention, with the stages and their counts', async () => {
      seed(3, (i) => ({ ageDays: [0, 1, 12][i - 1]!, ...(i === 2 ? { assignee: ANA } : {}) }));
      fake.add({ id: 'a1', title: 'Being assessed one', stage: 'assessment' });
      renderApp('/');
      const row = await rowOf('Request 1');
      const cells = within(row)
        .getAllByRole('cell')
        .map((c) => c.textContent);
      expect(cells).toEqual(expect.arrayContaining([expect.stringMatching(/Request 1/), 'Sam Ortiz', 'Today', 'Nobody', 'Unassigned']));
      expect(within(await rowOf('Request 2')).getByText('1 day')).toBeInTheDocument();
      expect(within(await rowOf('Request 2')).getByText('Assigned to Ana Shah')).toBeInTheDocument();
      expect(within(await rowOf('Request 3')).getByText('12 days')).toBeInTheDocument();
      for (const h of ['Request', 'Submitter', 'Age', 'Assignee', 'What needs attention']) expect(screen.getByRole('columnheader', { name: h })).toBeInTheDocument();
      const stages = screen.getByRole('navigation', { name: 'Stages' });
      await waitFor(() => expect(within(stages).getByRole('button', { name: /With a business analyst.*3/ })).toBeInTheDocument());
      expect(within(stages).getByRole('button', { name: /Being assessed.*1/ })).toBeInTheDocument();
      expect(within(stages).getByRole('button', { name: /With a business analyst/ })).toHaveAttribute('aria-current', 'true');
      // a stage without a queue (drafts) is not offered
      expect(within(stages).queryByRole('button', { name: /Draft/ })).toBeNull();
    });

    it('keeps the count of a stage in the colour of its button, so it never fades into the hover fill', async () => {
      seed(1);
      renderApp('/');
      const stages = await screen.findByRole('navigation', { name: 'Stages' });
      const count = (await within(stages).findAllByText(/^\d+$/))[0]!;
      expect(has(count, 'color', 'inherit')).toBe(true);
    });

    it('opens a request in the workspace from its reference', async () => {
      seed(1);
      const { router } = renderApp('/');
      const link = await screen.findByRole('link', { name: /INN-2026-0001/ });
      expect(link).toHaveAttribute('href', '/submissions/r1/workspace');
      // one link per row, holding the reference and the title, and its spoken name starts with the words on screen
      expect(link).toHaveAccessibleName('INN-2026-0001 Request 1');
      expect(within(link.closest('tr')!).getAllByRole('link')).toHaveLength(1);
      expect(screen.queryByRole('columnheader', { name: 'Title' })).toBeNull();
      await userEvent.setup().click(link);
      expect(router.state.location.pathname).toBe('/submissions/r1/workspace');
    });

    it('chooses the stage; the list for that stage is one request', async () => {
      const user = userEvent.setup();
      seed(1);
      fake.add({ id: 'a1', title: 'Assess me', stage: 'assessment' });
      renderApp('/');
      await rowOf('Request 1');
      const before = fake.pageReads().length;
      await user.click(screen.getByRole('button', { name: /Being assessed/ }));
      await rowOf('Assess me');
      expect(screen.queryByText('Request 1')).toBeNull();
      expect(fake.pageReads()).toHaveLength(before + 1);
      expect(fake.pageReads().at(-1)?.path).toBe('/queues/innovation/stages/assessment');
    });

    it('pages 25 at a time from the server: one request per page, Previous returns to a page already read', async () => {
      const user = userEvent.setup();
      seed(30);
      renderApp('/');
      await rowOf('Request 1');
      expect(links()).toHaveLength(25);
      expect(screen.getByText('Showing 1–25 of 30')).toBeInTheDocument();
      expect(fake.pageReads()).toHaveLength(1);
      expect(fake.pageReads()[0]?.params).toMatchObject({ limit: 25 });
      await user.click(screen.getByRole('button', { name: 'Next page of requests' }));
      await rowOf('Request 30');
      expect(links()).toHaveLength(5);
      expect(screen.getByText('Showing 26–30 of 30')).toBeInTheDocument();
      expect(fake.pageReads()).toHaveLength(2);
      expect(fake.pageReads()[1]?.params).toMatchObject({ limit: 25, cursor: '25' });
      await user.click(screen.getByRole('button', { name: 'Previous page of requests' }));
      await screen.findByText('Showing 1–25 of 30');
      expect(fake.pageReads()).toHaveLength(2);
    });

    it('"Assigned to me" shows only mine, starts again at page 1, and is one request', async () => {
      const user = userEvent.setup();
      seed(30);
      fake.records.get('r28')!.assignee = BEA;
      fake.queue.splice(
        0,
        fake.queue.length,
        ...[...fake.records.values()].map((r) => ({
          ...fake.queue.find((i) => i.id === r.id)!,
          ...(r.assignee ? { assignee: r.assignee, assignedToMe: true, attentionReason: 'Waiting for you' } : {}),
        })),
      );
      renderApp('/');
      await rowOf('Request 1');
      await user.click(screen.getByRole('button', { name: 'Next page of requests' }));
      await rowOf('Request 28');
      const before = fake.pageReads().length;
      await user.click(screen.getByRole('button', { name: 'Assigned to me' }));
      await waitFor(() => expect(links()).toHaveLength(1));
      expect(fake.pageReads()).toHaveLength(before + 1);
      expect(fake.pageReads().at(-1)?.params).toMatchObject({ assignedToMe: true, limit: 25 });
      expect(fake.pageReads().at(-1)?.params).not.toHaveProperty('cursor');
      expect(screen.getByRole('button', { name: 'Assigned to me' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByText('Showing 1–1 of 1')).toBeInTheDocument();
    });

    it('says in words when it is loading, empty and when it could not be read, and Try again reads it again', async () => {
      const user = userEvent.setup();
      fake.failQueue = 1;
      renderApp('/');
      expect(await screen.findByText('Loading the queue…')).toBeInTheDocument();
      expect(await screen.findByText('We could not load the queue.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Nothing is waiting in this stage.')).toBeInTheDocument();
    });

    it('passes axe', async () => {
      seed(3);
      const { container } = renderApp('/');
      await rowOf('Request 1');
      expect(await axe(container, noContrast)).toHaveNoViolations();
    });
  });

  describe('Queue: Assign to me (D-45: assignment never locks)', () => {
    it('is one request, updates the row at once without re-reading the list, and says what it did', async () => {
      const user = userEvent.setup();
      seed(2);
      renderApp('/');
      const row = await rowOf('Request 1');
      const reads = fake.queueReads().length;
      await user.click(within(row).getByRole('button', { name: 'Assign INN-2026-0001 to me' }));
      await waitFor(() => expect(within(row).getByText('New — needs triage')).toBeInTheDocument());
      expect(within(row).getByText('Bea Lin')).toBeInTheDocument();
      expect(within(row).queryByRole('button', { name: /Assign/ })).toBeNull();
      expect(fake.writes()).toHaveLength(1);
      expect(fake.writes()[0]).toMatchObject({ method: 'PUT', path: '/submissions/r1/assignee', body: { oid: BEA.oid, expectedVersion: 3 } });
      expect(fake.queueReads()).toHaveLength(reads);
      expect(await screen.findByText('INN-2026-0001 assigned to you. Stage unchanged.')).toBeInTheDocument();
      // the other request is untouched
      expect(within(await rowOf('Request 2')).getByText('Unassigned')).toBeInTheDocument();
    });

    it('is offered on a request a colleague holds, and takes it over without locking anyone', async () => {
      const user = userEvent.setup();
      seed(1, () => ({ assignee: ANA }));
      renderApp('/');
      const row = await rowOf('Request 1');
      await user.click(within(row).getByRole('button', { name: 'Assign INN-2026-0001 to me' }));
      await waitFor(() => expect(within(row).getByText('New — needs triage')).toBeInTheDocument());
      expect(fake.records.get('r1')?.assignee).toMatchObject({ oid: BEA.oid });
    });

    it('is keyboard operable: Tab to the button, Enter assigns', async () => {
      const user = userEvent.setup();
      seed(1);
      renderApp('/');
      const row = await rowOf('Request 1');
      within(row)
        .getByRole('button', { name: /Assign INN/ })
        .focus();
      await user.keyboard('{Enter}');
      await waitFor(() => expect(within(row).getByText('New — needs triage')).toBeInTheDocument());
    });

    it('puts the row back and says nothing changed when the server fails', async () => {
      const user = userEvent.setup();
      seed(1);
      fake.failAssign = 'server';
      renderApp('/');
      const row = await rowOf('Request 1');
      await user.click(within(row).getByRole('button', { name: 'Assign INN-2026-0001 to me' }));
      expect(await screen.findByText('INN-2026-0001 was not assigned to you.')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('Nothing changed');
      await waitFor(() => expect(within(row).getByText('Unassigned')).toBeInTheDocument());
      expect(within(row).getByRole('button', { name: 'Assign INN-2026-0001 to me' })).toBeInTheDocument();
      expect(fake.records.get('r1')?.assignee).toBeUndefined();
    });

    it('a request that changed meanwhile (409) is put back and the list is read again, once', async () => {
      const user = userEvent.setup();
      seed(1);
      fake.failAssign = 'conflict';
      renderApp('/');
      const row = await rowOf('Request 1');
      const pages = fake.pageReads().length;
      await user.click(within(row).getByRole('button', { name: /Assign INN/ }));
      expect(await screen.findByText(/Somebody changed it first/)).toBeInTheDocument();
      await waitFor(() => expect(fake.pageReads()).toHaveLength(pages + 1));
      expect(within(await rowOf('Request 1')).getByText('Unassigned')).toBeInTheDocument();
    });
  });
});
