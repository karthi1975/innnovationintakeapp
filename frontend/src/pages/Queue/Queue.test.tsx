import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { ANA, BEA, FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { has } from '../../test/cssOf.ts';
import { renderApp } from '../../test/renderApp.tsx';

// Dialogs and a long form render slowly when the whole suite runs at once: wait longer, never poll for less.
configure({ asyncUtilTimeout: 4000 });

let fake: FakeWorkspaceApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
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
    expect(screen.queryByRole('heading', { name: /^Welcome/ })).toBeNull();
  });

  it('a submitter keeps the current Home, and never reads the queue', async () => {
    fake.me = { ...fake.me, roles: ['submitter'] };
    usePersonaStore.setState({ personaId: 'sam-ortiz' });
    // Home reads the submitter list; the staff fake has none, which Home says in words.
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: /^Welcome/ })).toBeInTheDocument();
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
    const cells = within(row).getAllByRole('cell').map((c) => c.textContent);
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
    fake.queue.splice(0, fake.queue.length, ...[...fake.records.values()].map((r) => ({ ...fake.queue.find((i) => i.id === r.id)!, ...(r.assignee ? { assignee: r.assignee, assignedToMe: true, attentionReason: 'Waiting for you' } : {}) })));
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
    within(row).getByRole('button', { name: /Assign INN/ }).focus();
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
    expect(await screen.findByText(/changed while you were looking/)).toBeInTheDocument();
    await waitFor(() => expect(fake.pageReads()).toHaveLength(pages + 1));
    expect(within(await rowOf('Request 1')).getByText('Unassigned')).toBeInTheDocument();
  });
});

