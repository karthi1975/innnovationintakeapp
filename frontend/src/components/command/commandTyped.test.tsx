// What typed words lead to (QA-known-problems 2 and 3): Enter opens the request before it assigns it, and what was said of one number goes when something else is typed.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSteps } from '../../hooks/stepRecord.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { submissionService } from '../../services/submissionService.ts';
import { BEA, FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { queueService } from '../../services/queueService.ts';
import { buildCommands, showCommands, startOf } from './commands.ts';

let fake: FakeWorkspaceApi;
beforeEach(() => {
  resetSteps();
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
  // Waits for the requester: no step is due, so nothing but "Assign to me" and the request itself is about it.
  fake.add({ id: 'r1', title: 'Beta clinic screens', stage: 'moreInfo' });
  fake.add({ id: 'r2', title: 'Gamma ward tablets', stage: 'moreInfo' });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const open = async (route = '/home') => {
  const app = renderApp(route);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Find a request or page' }));
  const box = await screen.findByRole('combobox');
  await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Loading'));
  return { ...app, user, box };
};
const writes = () => fake.calls.filter((c) => c.method === 'PUT');
const options = () => screen.getAllByRole('option').map((o) => o.textContent ?? '');
const refused = (status: number) => ({ isAxiosError: true, response: { status, data: {} } });

describe('Enter never assigns by surprise', () => {
  it('typing the title of a request nobody has and pressing Enter opens it; "Assign to me" stands after it', async () => {
    const { router, user, box } = await open();
    await user.type(box, 'beta clinic');
    await screen.findByRole('option', { name: /^Assign to me: Beta clinic screens/ });
    expect(options()[0]).toMatch(/^Beta clinic screens/);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/submissions/r1/workspace'));
    expect(writes()).toHaveLength(0);
  });

  it('the same on the request\'s own page', async () => {
    const { user, box } = await open('/submissions/r1/workspace');
    await user.type(box, 'beta clinic');
    await screen.findByRole('option', { name: /^Assign to me: Beta clinic screens/ });
    expect(options()[0]).toMatch(/^Beta clinic screens/);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    expect(writes()).toHaveLength(0);
  });

  it('letters that are only in the words "Assign to me" choose nothing by themselves', async () => {
    const { user, box } = await open();
    await user.type(box, 'to me');
    await screen.findByRole('option', { name: /^Assign to me: Beta/ });
    await user.keyboard('{Enter}');
    expect(writes()).toHaveLength(0);
    expect(box).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{ArrowDown}');
    expect(box).toHaveAttribute('aria-activedescendant');
  });

  it('"assign" and the title reach it: Enter then assigns', async () => {
    const { user, box } = await open();
    await user.type(box, 'assign beta');
    await waitFor(() => expect(options()).toHaveLength(1));
    await user.keyboard('{Enter}');
    expect(await screen.findAllByText('Assigned to you.')).not.toHaveLength(0);
    expect(fake.records.get('r1')?.assignee?.oid).toBe(BEA.oid);
  });
});

describe('what was said of one number goes when something else is typed', () => {
  it('"We could not find" goes at once, and "Nothing matches" is said for the new words', async () => {
    const { user, box } = await open();
    vi.spyOn(submissionService, 'byReference').mockRejectedValueOnce(refused(404));
    await user.type(box, 'itr-2026-9999');
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/We could not find ITR-2026-9999/)).toBeInTheDocument();
    await user.keyboard('{Backspace}');
    expect(screen.queryByText(/We could not find/)).toBeNull();
    await user.clear(box);
    await user.type(box, 'zzzz');
    expect(screen.queryByText(/We could not find/)).toBeNull();
    expect(screen.getByText('Nothing matches “zzzz”.')).toBeInTheDocument();
  });

  it('a late answer to an older number says nothing and moves nobody, and the next look-up does not wait for it', async () => {
    const { router, user, box } = await open();
    let fail: (e: unknown) => void = () => undefined;
    const lookup = vi.spyOn(submissionService, 'byReference').mockImplementationOnce(() => new Promise((_, no) => { fail = no; }));
    await user.type(box, 'itr-2026-9999');
    await user.keyboard('{Enter}');
    expect(await screen.findAllByText('Looking for ITR-2026-9999…')).not.toHaveLength(0);
    await user.type(box, '8');
    expect(screen.queryAllByText(/Looking for/)).toHaveLength(0);
    lookup.mockRejectedValueOnce(refused(404));
    await user.keyboard('{Enter}');
    expect(await screen.findByText(/We could not find ITR-2026-99998/)).toBeInTheDocument();
    fail(refused(404));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/We could not find ITR-2026-9999\./)).toBeNull();
    expect(within(screen.getByRole('dialog')).getAllByRole('alert')).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/home');
  });
});

describe('"assign" and Enter take the request that is open, or nothing when it is not clear which', () => {
  it("on a request's own page it is that request, under \"On this request\", whatever comes first in the work list", async () => {
    const { user, box } = await open('/submissions/r2/workspace');
    await user.type(box, 'assign');
    const here = within(screen.getByRole('group', { name: 'On this request' })).getAllByRole('option');
    expect(here.map((o) => o.textContent)).toEqual([expect.stringMatching(/^Assign to me: Gamma ward tablets/)]);
    await user.keyboard('{Enter}');
    await screen.findAllByText('Assigned to you.');
    expect(fake.records.get('r2')?.assignee?.oid).toBe(BEA.oid);
    expect(fake.records.get('r1')?.assignee).toBeUndefined();
  });

  it.each(['assign', 'assign to me', 'Assign t'])('when the open request is already theirs, "%s" chooses nothing: Enter does not take the only other one', async (typed) => {
    fake.records.get('r2')!.assignee = { oid: BEA.oid, name: BEA.name };
    const { user, box } = await open('/submissions/r2/workspace');
    await user.type(box, typed);
    await screen.findByRole('option', { name: /^Assign to me: Beta/ });
    expect(box).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{Enter}');
    expect(writes()).toHaveLength(0);
    // The title says which one is meant.
    await user.clear(box);
    await user.type(box, 'assign beta');
    await user.keyboard('{Enter}');
    await screen.findAllByText('Assigned to you.');
    expect(fake.records.get('r1')?.assignee?.oid).toBe(BEA.oid);
  });

  it("the same on a review's page, and while the open request is in no list yet", () => {
    const review = (id: string, domain: string, assignedToMe: boolean) => ({ id, domain, typeId: 'innovation', reference: 'INN-2026-0001', title: 'Same', submitterName: 'Sam', reviewStatus: 'awaiting', assignedToMe, version: 1 });
    const rows = (reviews: unknown[]) => showCommands(buildCommands({ work: [], reviews: reviews as never, pages: [], here: 'r1', hereDomain: 'legal' }), 'assign').flatMap((s) => s.items);
    const mine = rows([review('r1', 'legal', true), review('r1', 'security', false)]);
    expect(mine.map((c) => c.id)).toEqual(['assignReview:r1:security']);
    expect(startOf(mine, 'assign', true, true)).toBeUndefined();
    const unknown = rows([review('r9', 'legal', false)]);
    expect(startOf(unknown, 'assign', true, true)).toBeUndefined();
    expect(startOf(unknown, 'assign', true, false)?.id).toBe('assignReview:r9:legal');
  });

  it('there its title opens it first, and "Assign to me" stands after it in the same group', async () => {
    const { user, box } = await open('/submissions/r2/workspace');
    await user.type(box, 'gamma');
    const here = within(screen.getByRole('group', { name: 'On this request' })).getAllByRole('option');
    expect(here.map((o) => o.textContent)).toEqual([expect.stringMatching(/^Gamma ward/), expect.stringMatching(/^Assign to me: Gamma/)]);
  });

  it('with no request open and several to take, nothing is chosen; one left is', async () => {
    const { user, box } = await open();
    await user.type(box, 'assign');
    expect(options()).toHaveLength(2);
    expect(box).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{Enter}');
    expect(writes()).toHaveLength(0);
    await user.type(box, ' gamma');
    await user.keyboard('{Enter}');
    await screen.findAllByText('Assigned to you.');
    expect(fake.records.get('r2')?.assignee?.oid).toBe(BEA.oid);
  });

  it('while the lists are still being read, one row may not be the only one: nothing is chosen', () => {
    const work = [{ id: 'r1', typeId: 'innovation', reference: 'INN-2026-0001', title: 'Beta', stage: { id: 'triage' }, assignedToMe: false, version: 1, group: 'waiting', why: { kind: 'submitter' } }] as never;
    const flat = showCommands(buildCommands({ work, reviews: [], pages: [] }), 'assign').flatMap((s) => s.items);
    expect(startOf(flat, 'assign', false)).toBeUndefined();
    expect(startOf(flat, 'assign', true)?.id).toBe('assign:r1');
  });

  it.each(['a list could not be read', 'the server cut a list short'])('%s: the only row shown may not be the only one, so nothing is chosen; the open request still is', async (why) => {
    const real = queueService.work.bind(queueService);
    fake.records.delete('r2');
    if (why.startsWith('a list')) fake.types.push({ ...fake.types[0]!, id: 'grant', label: 'Grant', order: 2 });
    vi.spyOn(queueService, 'work').mockImplementation(async (typeId, mine) => {
      if (why.startsWith('the server')) return { ...(await real(typeId, mine)), truncated: true };
      if (typeId !== 'innovation') throw refused(500);
      return real(typeId, mine);
    });
    const { user, box, router } = await open();
    await user.type(box, 'assign');
    expect(options()).toHaveLength(1);
    expect(box).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{Escape}');
    await router.navigate('/submissions/r1/workspace');
    await user.click(await screen.findByRole('button', { name: 'Find a request or page' }));
    await user.type(await screen.findByRole('combobox'), 'assign');
    await waitFor(() => expect(screen.getByRole('combobox')).toHaveAttribute('aria-activedescendant'));
  });

  it('the open request is never cut off by the other ones', () => {
    const work = Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, typeId: 'innovation', reference: `INN-2026-00${i + 10}`, title: `T${i}`, stage: { id: 'triage' }, assignedToMe: false, version: 1, group: 'waiting', why: { kind: 'submitter' } })) as never;
    const shown = showCommands(buildCommands({ work, reviews: [], pages: [], here: 'r29' }), 'assign');
    expect(shown[0]).toMatchObject({ group: 'On this request', items: [{ id: 'assign:r29' }] });
    expect(startOf(shown.flatMap((s) => s.items), 'assign', true)?.id).toBe('assign:r29');
  });

  it("on a review's page it is the review of that IT domain, also for a reviewer of two", () => {
    const review = (id: string, domain: string) => ({ id, domain, typeId: 'innovation', reference: 'INN-2026-0001', title: 'Same', submitterName: 'Sam', reviewStatus: 'awaiting', assignedToMe: false, version: 1 });
    const reviews = [review('r0', 'security'), review('r1', 'security'), review('r1', 'legal')] as never;
    const flat = showCommands(buildCommands({ work: [], reviews, pages: [], here: 'r1', hereDomain: 'legal' }), 'assign').flatMap((s) => s.items);
    expect(startOf(flat, 'assign', true)?.id).toBe('assignReview:r1:legal');
  });

  it("on the reviewer's own page Enter takes the open review", async () => {
    fake.uninstall();
    const reviewer = new FakeReviewApi();
    reviewer.install();
    usePersonaStore.setState({ personaId: 'reviewer-security' });
    try {
      const { user, box } = await open('/submissions/r1/domains/security');
      await user.type(box, 'assign');
      expect(within(await screen.findByRole('group', { name: 'On this request' })).getAllByRole('option')).toHaveLength(1);
      await user.keyboard('{Enter}');
      await waitFor(() => expect(reviewer.writes()).toHaveLength(1));
      expect(reviewer.writes()[0]?.path).toBe('/submissions/r1/domains/security/assignee');
    } finally {
      reviewer.uninstall();
    }
  });
});

describe('typing while an assign is on its way', () => {
  it('its late "Assigned to you." names the request; a failure is still said', async () => {
    const { user, box } = await open();
    const real = queueService.assign.bind(queueService);
    let go: () => void = () => undefined;
    const slow = vi.spyOn(queueService, 'assign').mockImplementation(async (...a) => {
      await new Promise<void>((r) => (go = r));
      return real(...a);
    });
    await user.type(box, 'assign beta');
    await user.keyboard('{Enter}');
    await user.clear(box);
    await user.type(box, 'gamma');
    go();
    const reference = fake.records.get('r1')!.reference;
    expect(await screen.findAllByText(`${reference}: Assigned to you.`)).not.toHaveLength(0);
    slow.mockImplementation(async () => {
      await new Promise<void>((r) => (go = r));
      throw refused(409);
    });
    await user.clear(box);
    await user.type(box, 'assign gamma');
    await user.keyboard('{Enter}');
    await user.type(box, 'x');
    go();
    expect(await screen.findByRole('alert')).toHaveTextContent(`${fake.records.get('r2')!.reference} was not assigned to you.`);
  });
});
