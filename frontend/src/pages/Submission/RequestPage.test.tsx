// S23 (ARCH-all-screens screen 5, D-98, D-100): the request page says where it is and what comes next, draws the request, and keeps its folds.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { AxiosError } from 'axios';
import { api } from '../../services/api.ts';
import { FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { workspaceDefinition } from '../../test/fakeWorkspaceApi.ts';
import { submitterDefinition } from '../../test/fakeSubmissionApi.ts';
import type { Definition } from '@intake/shared/definitions/types';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
const zone = process.env['TZ'];
// A calendar day must not move in Utah: the tests read the page west of UTC.
beforeAll(() => {
  process.env['TZ'] = 'America/Denver';
});
afterAll(() => {
  if (zone === undefined) delete process.env['TZ'];
  else process.env['TZ'] = zone;
});
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'sam-ortiz' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const reviews = [
  { domain: 'security', label: 'Security', status: 'signedOff' as const, signedOffAt: '2026-12-02T09:00:00.000Z', comment: 'Complete.' },
  { domain: 'legal', label: 'Legal', status: 'awaiting' as const, openedAt: '2026-12-01T09:00:00.000Z' },
];
const routing = reviews.map((r) => ({ domain: r.domain, label: r.label, routed: true, byDecision: true as const, reason: `${r.label} reviews it` }));

describe('the one line under the title', () => {
  it('in domain review it counts the signed-off domains and says what is next; a domain that was only asked says "Asked N days ago"', async () => {
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    renderApp('/submissions/a1');
    const line = (await screen.findByText('With 2 IT domains, 1 signed off.')).closest('p') as HTMLElement;
    expect(line).toHaveTextContent('Next, a governance body decides.');
    const lanes = screen.getByRole('list', { name: 'IT domains' });
    expect(within(lanes).getByText('Legal').closest('li')).toHaveTextContent(/Asked \d+ days? ago/);
    expect(within(lanes).getByText('Security').closest('li')).toHaveTextContent('Signed off December 2');
  });

  it('in governance it names the body, and says only "governance" when none is sent (D-100)', async () => {
    fake.add({ id: 'g1', stage: 'governance', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews, governanceBody: 'EAC' });
    fake.add({ id: 'g2', stage: 'governance', reference: 'ITR-2026-0002', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    const { router } = renderApp('/submissions/g1');
    expect(await screen.findByText(/^With governance \(EAC\)/)).toBeInTheDocument();
    await act(() => router.navigate('/submissions/g2'));
    expect(await screen.findByText(/^With governance, today\./)).toBeInTheDocument();
    expect(screen.queryByText(/\(EAC\)/)).toBeNull();
  });

  it('decided: the outcome, the body and the calendar day, never a day early, in en-US words', async () => {
    fake.add({
      id: 'd1',
      stage: 'decided',
      reference: 'ITR-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: reviews,
      decision: { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2025-12-25' },
    });
    renderApp('/submissions/d1');
    // An earlier year is said; this year it would not be.
    expect(await screen.findByText('Approved by EAC on December 25, 2025.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'The decision' })).toBeNull();
  });

  it('a reopened request says so and shows no old decision', async () => {
    fake.add({
      id: 'r1',
      stage: 'assessment',
      reference: 'ITR-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: reviews,
      decision: { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-12-25' },
      history: [{ id: 'h1', at: '2026-12-26T10:00:00.000Z', actor: 'Admin', action: 'reopen', label: 'Reopened', reason: 'The pilot moved.' }],
    });
    renderApp('/submissions/r1');
    expect(await screen.findByText('Reopened. It is with the intake coordinator again. \u201CThe pilot moved.\u201D')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'The decision' })).toBeNull();
    expect(screen.queryByText(/Approved/)).toBeNull();
  });

  it('sent back to the intake coordinator: the reason stands by the status line, and the picture does not say the IT domains are at work', async () => {
    fake.add({
      id: 'b1',
      stage: 'triage',
      reference: 'ITR-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: reviews.map((r) => ({ domain: r.domain, label: r.label, status: 'awaiting' as const, openedAt: '2026-12-20T10:00:00.000Z' })),
      history: [
        { id: 'h1', at: '2026-12-26T10:00:00.000Z', actor: 'Bea Lin', action: 'backToTriage', label: 'Back to the intake coordinator', fromStage: 'domainReview', toStage: 'triage', reason: 'The plan changed.' },
        { id: 'h2', at: '2026-12-26T11:00:00.000Z', actor: 'Bea Lin', action: 'attachmentAdded', label: 'File added' },
      ],
    });
    renderApp('/submissions/b1');
    expect(await screen.findByText('It is back with the intake coordinator. \u201CThe plan changed.\u201D')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'IT domains' });
    expect(within(list).getAllByText('Paused').length).toBeGreaterThan(0);
    expect(within(list).queryByText(/^Asked/)).toBeNull();
    expect(screen.queryByRole('heading', { name: /IT domains working on this/ })).toBeNull();
  });

  it('and a question asked after that: the IT domains are still paused, not "asked N days ago"', async () => {
    fake.add({
      id: 'b3',
      stage: 'moreInfo',
      reference: 'ITR-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: reviews.map((r) => ({ domain: r.domain, label: r.label, status: 'awaiting' as const, openedAt: '2026-12-20T10:00:00.000Z' })),
    });
    renderApp('/submissions/b3');
    const list = await screen.findByRole('list', { name: 'IT domains' });
    expect(within(list).getAllByText('Paused').length).toBeGreaterThan(0);
    expect(within(list).queryByText(/^Asked|^Not started/)).toBeNull();
    expect(screen.queryByRole('heading', { name: /IT domains working on this/ })).toBeNull();
  });

  it('with the coordinator, routed but not asked yet: the heading does not say the IT domains are working on it', async () => {
    fake.add({ id: 'b5', stage: 'triage', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing });
    renderApp('/submissions/b5');
    expect(await screen.findByRole('heading', { name: /^IT domains on this request: 0 of/ })).toBeInTheDocument();
  });

  it('not taken forward with IT domains that had not signed off: not finished', async () => {
    fake.add({
      id: 'b4',
      stage: 'disqualified',
      reference: 'ITR-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: reviews.map((r) => ({ domain: r.domain, label: r.label, status: 'awaiting' as const, openedAt: '2026-12-20T10:00:00.000Z' })),
    });
    renderApp('/submissions/b4');
    const list = await screen.findByRole('list', { name: 'IT domains' });
    expect(within(list).getAllByText('Not finished').length).toBeGreaterThan(0);
    expect(within(list).queryByText(/^Asked|^Not started/)).toBeNull();
  });

  it('a send-back whose reason the requester may not read says only where the request is', async () => {
    fake.add({
      id: 'b2',
      stage: 'triage',
      reference: 'ITR-2026-0001',
      answers: COMPLETE_ROUND1,
      history: [{ id: 'h1', at: '2026-12-26T10:00:00.000Z', actor: 'Bea Lin', action: 'backToTriage', label: 'Back to the intake coordinator', toStage: 'triage' }],
    });
    renderApp('/submissions/b2');
    expect(await screen.findByText('It is back with the intake coordinator.')).toBeInTheDocument();
  });

  it('not taken forward gives the reason, and there is no picture when no domain was asked', async () => {
    fake.add({ id: 'q1', stage: 'disqualified', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/q1');
    expect(await screen.findByText('Not taken forward.')).toBeInTheDocument();
    expect(screen.queryByText('Governance')).toBeNull();
    expect(screen.queryByRole('list', { name: 'IT domains' })).toBeNull();
  });

  it('an older request with no domains says it is being reviewed, and draws no empty picture', async () => {
    fake.add({ id: 'o1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/o1');
    expect(await screen.findByText('Being reviewed.')).toBeInTheDocument();
    expect(screen.queryByText('Sent')).toBeNull();
  });
});

describe('the one red button', () => {
  it('is "Answer 2 questions" (the banner\'s), only when something was asked', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'm1',
      stage: 'moreInfo',
      reference: 'ITR-2026-0001',
      answers: COMPLETE_ROUND1,
      infoRequest: { message: 'Which units?', askedQuestionIds: ['basics.beneficiaries', 'basics.title'], askedBy: 'Ana Shah', at: '2026-12-05T10:00:00Z' },
    });
    fake.add({ id: 't1', stage: 'triage', reference: 'ITR-2026-0002', answers: COMPLETE_ROUND1 });
    const { router } = renderApp('/submissions/m1');
    const answer = await screen.findByRole('button', { name: 'Answer 2 questions' });
    expect(getComputedStyle(answer).backgroundColor).toBe('rgb(190, 0, 0)');
    expect(screen.getAllByRole('button').filter((b) => getComputedStyle(b).backgroundColor === 'rgb(190, 0, 0)')).toHaveLength(1);
    await user.click(answer);
    expect(router.state.location.pathname).toBe('/submissions/m1/respond');
    await act(() => router.navigate('/submissions/t1'));
    await screen.findByText('Your answers (7)');
    expect(screen.queryByRole('button', { name: /Answer/ })).toBeNull();
  });
});

describe('the domain box', () => {
  it("a domain's name opens why it was asked, from the record; nothing is printed under the row", async () => {
    const user = userEvent.setup();
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    renderApp('/submissions/a1');
    await screen.findByText('With 2 IT domains, 1 signed off.');
    expect(screen.queryByText('Legal reviews it')).toBeNull();
    await user.click(await screen.findByRole('button', { name: /^Legal/ }));
    expect(await screen.findByText('“Legal reviews it”')).toBeInTheDocument();
  });

  it.each([6, 9])('works with %i domains: one short row each, passes axe', async (n) => {
    const names = ['AI', 'Applications', 'Architecture', 'Compliance', 'Data', 'Innovation', 'Legal', 'Project Management', 'Security'].slice(0, n);
    const rt = names.map((label) => ({ domain: label.toLowerCase(), label, routed: true, reason: `${label} reviews it` }));
    const rv = names.map((label, i) => ({
      domain: label.toLowerCase(),
      label,
      status: i === 0 ? ('signedOff' as const) : ('awaiting' as const),
      ...(i === 0 ? { signedOffAt: '2026-12-02T09:00:00.000Z' } : { openedAt: '2026-12-01T09:00:00.000Z' }),
    }));
    fake.add({ id: 'n1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing: rt, domainReviews: rv });
    const { container } = renderApp('/submissions/n1');
    expect(await screen.findByText(`With ${n} IT domains, 1 signed off.`)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'IT domains' })).getAllByRole('listitem')).toHaveLength(n);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('passes axe in governance and when decided', async () => {
    fake.add({ id: 'g1', stage: 'governance', reference: 'ITR-2026-0002', answers: COMPLETE_ROUND1, routing, domainReviews: reviews, governanceBody: 'EAC' });
    const { container, router } = renderApp('/submissions/g1');
    await screen.findByText(/^With governance \(EAC\)/);
    expect(await axe(container, noContrast)).toHaveNoViolations();
    fake.add({
      id: 'd1',
      stage: 'decided',
      reference: 'ITR-2026-0003',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: reviews,
      decision: { 'gov.body': 'eac', 'gov.decision': 'approved', 'gov.date': '2026-03-31' },
    });
    await act(() => router.navigate('/submissions/d1'));
    await screen.findByText(/^Approved by EAC/);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('the folds, the export, and a staff member at this address', () => {
  it('folds are plain rows: your answers, files, history; Export to PDF is below them, not above the picture', async () => {
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: reviews });
    renderApp('/submissions/a1');
    await screen.findByText('With 2 IT domains, 1 signed off.');
    const pdf = await screen.findByRole('button', { name: /PDF/ });
    const lanes = screen.getByRole('list', { name: 'IT domains' });
    const history = screen.getByText(/^History/);
    expect(Boolean(lanes.compareDocumentPosition(pdf) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(Boolean(history.compareDocumentPosition(pdf) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it('a staff member who opens a request that is not theirs gets the same words as before, and nothing of the request', async () => {
    fake.add({ id: 'o1', forbidden: true });
    renderApp('/submissions/o1');
    expect(await screen.findByText('You do not have access to this request.')).toBeInTheDocument();
    expect(screen.getByText('You can only open requests you sent in.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'IT domains' })).toBeNull();
  });
});

describe('a lost answer in a door dialog on this page', () => {
  it('says it could not tell whether it was saved, keeps the words, and Reload lets the person go on', async () => {
    const user = userEvent.setup();
    const staff: Definition = withDoorView(workspaceDefinition(), 'paged');
    const sub = submitterDefinition();
    const view = staff.views.find((v) => v.id === 'doorv')!;
    const doors = new FakeDoorsApi([], 'submitter');
    doors.submitterDefinition = {
      ...sub,
      sections: [...sub.sections, ...staff.sections.filter((x) => x.id === 'door.data')],
      questions: [...sub.questions, ...staff.questions.filter((q) => q.scope === 'door')],
      views: [...sub.views, view],
    };
    doors.overview.requirements = [
      requirementView({
        requirementId: 'data.intake',
        kind: 'questions',
        label: 'Data intake questions',
        viewId: 'doorv',
        actions: { saveAnswers: { allowed: true, reasons: [] } },
      }),
    ];
    doors.install();
    const inner = api.defaults.adapter as (c: unknown) => Promise<unknown>;
    let drop = true;
    api.defaults.adapter = (config) => {
      if (drop && config.method === 'patch') {
        drop = false;
        return Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', config));
      }
      return inner(config) as never;
    };
    try {
      fake.add({ id: 'a1', stage: 'domainReview', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
      renderApp('/submissions/a1');
      const card = await screen.findByRole('group', { name: 'Needed from you' });
      const box = await within(card).findByRole('textbox', { name: /Which tables are needed/ });
      await user.type(box, 'Admissions');
      await user.tab();
      expect(await screen.findByText(/We could not tell whether it was saved/)).toBeInTheDocument();
      expect(box).toHaveValue('Admissions');
      await user.click(screen.getByRole('button', { name: 'Reload' }));
      await waitFor(() => expect(screen.queryByText(/We could not tell whether it was saved/)).toBeNull());
    } finally {
      api.defaults.adapter = inner as never;
      doors.uninstall();
    }
  });
});
