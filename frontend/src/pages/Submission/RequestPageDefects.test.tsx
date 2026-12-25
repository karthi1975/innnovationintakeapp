// Review defects on the request page: the asked banner only while asked, "N days ago" from the move into the stage, door notes and every
// quote behind a domain's name, work with no IT domain, and the doors fallback.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

const day = (n: number, hour = 12) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
// The server still sends `infoRequest` after the reply, until the next request for more.
const replied = { message: 'Which units?', askedQuestionIds: ['basics.beneficiaries'], askedBy: 'Ana Shah', at: day(6) };
const routing = [{ domain: 'security', label: 'Security', routed: true, reason: 'Security reviews it' }];

describe('the asked banner and the red Answer button are only for a request that is asked', () => {
  it.each(['triage', 'domainReview', 'disqualified'])('stage %s: no banner, no Answer button, and the line does not say "asked you"', async (stage) => {
    fake.add({
      id: 'a1',
      stage,
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      infoRequest: replied,
      routing,
      domainReviews: [{ domain: 'security', label: 'Security', status: 'awaiting', openedAt: day(2) }],
    });
    renderApp('/submissions/a1');
    await screen.findByRole('heading', { level: 1 });
    await screen.findByText('Your answers (7)');
    expect(screen.queryByRole('region', { name: /You have been asked/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Answer/ })).toBeNull();
    expect(screen.queryByText(/asked you|You were asked/)).toBeNull();
  });

  it('the reply page says nothing is waiting once the request is no longer asked', async () => {
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0001', answers: COMPLETE_ROUND1, infoRequest: replied });
    renderApp('/submissions/a1/respond');
    expect(await screen.findByText('Nothing is waiting for you on this request.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /You have been asked/ })).toBeNull();
  });

  it('the asked banner says "Please look again at:"', async () => {
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0001', answers: COMPLETE_ROUND1, infoRequest: replied });
    renderApp('/submissions/m1');
    expect(await screen.findByText('Please look again at:')).toBeInTheDocument();
    expect(screen.queryByText(/analyst/i)).toBeNull();
  });
});

describe('"N days ago" counts from the move into the stage', () => {
  it('a later sign-off withdrawal does not change it', async () => {
    fake.add({
      id: 'g1',
      stage: 'governance',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      governanceBody: 'EAC',
      history: [
        { id: 'h1', at: day(5), actor: 'Bea', action: 'transition', label: 'Sent to governance', fromStage: 'domainReview', toStage: 'governance' },
        { id: 'h2', at: day(0), actor: 'Dan', action: 'signoff.withdrawn', label: 'Sign-off withdrawn' },
      ],
    });
    renderApp('/submissions/g1');
    expect(await screen.findByText(/^With governance \(EAC\), 5 days ago\./)).toBeInTheDocument();
  });
});

describe("the age is from the view's own stageEnteredAt, as Home has it, also after an Undo", () => {
  it('an Undo moved it back into the stage 2 days ago: the history says 5, the line says 2', async () => {
    fake.add({
      id: 'g1',
      stage: 'governance',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      governanceBody: 'EAC',
      viewStageEnteredAt: day(2),
      history: [{ id: 'h1', at: day(5), actor: 'Bea', action: 'transition', label: 'Sent to governance', fromStage: 'domainReview', toStage: 'governance' }],
    });
    renderApp('/submissions/g1');
    expect(await screen.findByText(/^With governance \(EAC\), 2 days ago\./)).toBeInTheDocument();
  });
});

describe('behind the domain name: door notes, every quote, work with no IT domain', () => {
  const doorItems = [
    {
      requirementId: 'sec.irq',
      domain: 'security',
      label: 'Risk form',
      state: 'complete' as const,
      reason: '',
      content: { externalForm: { status: 'Completed', reference: 'IRQ-77' } },
    },
    {
      requirementId: 'brief',
      domain: 'committee',
      label: 'Committee brief',
      state: 'inProgress' as const,
      reason: 'The committee wants a one-page brief.',
      content: { document: { seq: 2, issuedAt: day(1), model: { title: 'x', sections: [] } as never } },
    },
  ];

  it('the row says "Details", and the box says the form status, its reference and the version issued', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'a1',
      stage: 'domainReview',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: [{ domain: 'security', label: 'Security', status: 'awaiting', openedAt: day(2) }],
      doors: doorItems,
    });
    renderApp('/submissions/a1');
    const list = await screen.findByRole('list', { name: 'IT domains' });
    expect(within(within(list).getByText('Security').closest('li')!).getByText('Details')).toBeInTheDocument();
    expect(screen.queryByText(/IRQ-77/)).toBeNull();
    await user.click(within(list).getByRole('button', { name: /^Security/ }));
    expect(await screen.findByText(/Risk form: Completed, reference IRQ-77/)).toBeInTheDocument();
  });

  it('work with no IT domain is its own row, with its reason behind the name', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'a1',
      stage: 'domainReview',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: [{ domain: 'security', label: 'Security', status: 'awaiting', openedAt: day(2) }],
      doors: doorItems,
    });
    renderApp('/submissions/a1');
    const list = await screen.findByRole('list', { name: 'IT domains' });
    const row = within(list).getByText('Committee brief').closest('li')!;
    expect(within(row).getByText('In progress')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: /^Committee brief/ }));
    expect(await screen.findByText('The committee wants a one-page brief.')).toBeInTheDocument();
    expect(screen.getByText(/Committee brief: version 2 issued/)).toBeInTheDocument();
  });

  it('an AI-added domain says all its quotes, not only the first', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'a1',
      stage: 'domainReview',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      routing: [{ domain: 'ai', label: 'AI', routed: true, reason: 'Added automatically by AI.', addedByAi: true, quotes: ['reads each referral', 'ranks them by urgency'] }],
      domainReviews: [{ domain: 'ai', label: 'AI', status: 'awaiting', openedAt: day(2) }],
    });
    renderApp('/submissions/a1');
    await user.click(await screen.findByRole('button', { name: /^AI/ }));
    expect(await screen.findByText('“reads each referral”')).toBeInTheDocument();
    expect(screen.getByText('“ranks them by urgency”')).toBeInTheDocument();
  });

  it('the box and the row say the same words', async () => {
    const user = userEvent.setup();
    fake.add({
      id: 'a1',
      stage: 'domainReview',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: [{ domain: 'security', label: 'Security', status: 'awaiting', openedAt: day(3) }],
    });
    renderApp('/submissions/a1');
    await user.click(await screen.findByRole('button', { name: /^Security/ }));
    expect((await screen.findAllByText('Asked 3 days ago')).length).toBeGreaterThanOrEqual(2);
  });
});

describe('when the doors read fails', () => {
  it('the page uses the view\'s own door items: work saved says "Working on it", as Home does', async () => {
    fake.add({
      id: 'a1',
      stage: 'domainReview',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: [{ domain: 'security', label: 'Security', status: 'awaiting', openedAt: day(2) }],
      doors: [{ requirementId: 'sec.q', domain: 'security', label: 'Security questions', state: 'inProgress', reason: '' }],
    });
    renderApp('/submissions/a1');
    const list = await screen.findByRole('list', { name: 'IT domains' });
    expect(within(list).getByText('Security').closest('li')).toHaveTextContent('Working on it');
  });
});

describe('days are calendar days', () => {
  it('a domain asked yesterday evening says "Asked 1 day ago" this morning, not "today"', async () => {
    fake.add({
      id: 'a1',
      stage: 'domainReview',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: [{ domain: 'security', label: 'Security', status: 'awaiting', openedAt: day(1, 23) }],
    });
    renderApp('/submissions/a1');
    const list = await screen.findByRole('list', { name: 'IT domains' });
    // This holds when the test runs after 00:00 of a new day: yesterday 23:00 is a different calendar day from now whatever the hour.
    expect(within(list).getByText('Security').closest('li')).toHaveTextContent('Asked 1 day ago');
    await act(async () => {});
  });
});

describe('a sign-off that is out of date arrives with no date, reviewer or comment', () => {
  const stale = { domain: 'security', label: 'Security', status: 'needsReReview' as const };

  it('reads "Needs another look" on the row and in its box, with no gap words, and no "Comment" mark', async () => {
    const user = userEvent.setup();
    fake.add({ id: 'a1', stage: 'domainReview', reference: 'INN-2026-0001', answers: COMPLETE_ROUND1, routing, domainReviews: [stale] });
    renderApp('/submissions/a1');
    const list = await screen.findByRole('list', { name: 'IT domains' });
    const row = within(list).getByText('Security').closest('li')!;
    expect(row).toHaveTextContent('Needs another look');
    expect(row).not.toHaveTextContent(/Comment|undefined|Invalid|Signed off/);
    expect(screen.getByText(/^With 1 IT domain, not signed off yet\./)).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: /^Security/ }));
    expect((await screen.findAllByText('Needs another look')).length).toBeGreaterThanOrEqual(2);
    expect(document.body.textContent).not.toMatch(/undefined|Invalid Date|Signed off/);
  });
});

describe('the title is on the page in the first commit when it was opened from Home (moment 1: the title can travel)', () => {
  it('while the request is still being read, the heading already has the title the row had', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    fake.add({ id: 't1', stage: 'triage', reference: 'INN-2026-0001', answers: { ...COMPLETE_ROUND1, 'basics.title': 'Travelling title' } });
    renderApp('/');
    const link = await screen.findByRole('link', { name: 'Travelling title' });
    fake.holdGet = new Promise<void>((r) => (release = r));
    await user.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: /Travelling title/ })).toBeInTheDocument();
    expect(screen.getByText('Loading your request…')).toBeInTheDocument();
    release();
    await waitFor(() => expect(screen.queryByText('Loading your request…')).toBeNull());
    expect(screen.getAllByRole('heading', { level: 1, name: /Travelling title/ })).toHaveLength(1);
  });
});

describe('the domain names on the request page are regular weight, as in the mock-up', () => {
  it('the name of a domain is not bold', async () => {
    fake.add({
      id: 'w1',
      stage: 'domainReview',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      routing: [{ domain: 'security', label: 'Security', routed: true, reason: 'x' }],
      domainReviews: [{ domain: 'security', label: 'Security', status: 'awaiting', openedAt: '2026-12-01T09:00:00.000Z' }],
    });
    renderApp('/submissions/w1');
    const name = await screen.findByRole('button', { name: /^Security/ });
    expect(Number(getComputedStyle(name).fontWeight)).toBeLessThanOrEqual(400);
  });
});

describe('the box of a domain says only what is true about why it is there', () => {
  const open = async (routing: { domain: string; label: string; routed: boolean; reason: string; byDecision?: true }[]) => {
    fake.add({
      id: 'b1',
      stage: 'domainReview',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      routing,
      domainReviews: [{ domain: 'projectManagement', label: 'Project Management', status: 'awaiting', openedAt: '2026-12-01T09:00:00.000Z' }],
    });
    renderApp('/submissions/b1');
    await userEvent.setup().click(await screen.findByRole('button', { name: /^Project Management: why/ }));
    return screen.findByRole('dialog', { name: 'Project Management' });
  };
  it('a domain the rules routed (no decision of a person) is not said to be added by a person', async () => {
    const box = await open([{ domain: 'projectManagement', label: 'Project Management', routed: true, reason: 'The IT work is estimated at more than 80 hours.' }]);
    expect(box).not.toHaveTextContent(/Added by/);
    expect(box).toHaveTextContent('The rules for this kind of request ask for it.');
  });
  it('a domain a person decided says so, with the reason', async () => {
    const box = await open([{ domain: 'projectManagement', label: 'Project Management', routed: true, reason: 'Needed for the data feed.', byDecision: true }]);
    expect(box).toHaveTextContent('Added by a person');
    expect(box).toHaveTextContent('Needed for the data feed.');
  });
});

describe('Earlier questions (D-101): the requester reads their own earlier question and reply', () => {
  const add = (over: object = {}) =>
    fake.add({
      id: 'e1',
      stage: 'moreInfo',
      reference: 'INN-2026-0001',
      answers: COMPLETE_ROUND1,
      infoRequest: replied,
      ...over,
    });
  it('is not drawn when there is no earlier round', async () => {
    add();
    renderApp('/submissions/e1');
    await screen.findByText('Your answers (7)');
    expect(screen.queryByText(/Earlier questions/)).toBeNull();
  });
  it('is one closed fold with the count; opened it gives each question, who asked and when, and their reply', async () => {
    add({
      earlierInfo: [
        { question: 'Which units?', askedBy: 'Bea Lin', askedAt: '2025-12-01T10:00:00.000Z', reply: 'Med-surg first.', repliedAt: day(1) },
        { question: 'And the title?', askedBy: 'Bea Lin', askedAt: day(3) },
      ],
    });
    const user = userEvent.setup();
    const { container } = renderApp('/submissions/e1');
    const fold = await screen.findByText('Earlier questions (2)');
    expect(fold.closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText('Which units?')).not.toBeVisible();
    await user.click(fold);
    expect(await screen.findByText('Which units?')).toBeVisible();
    expect(screen.getByText('Med-surg first.')).toBeInTheDocument();
    expect(screen.getByText(/Bea Lin asked on December 1, 2025/)).toBeInTheDocument();
    expect(screen.getByText('And the title?')).toBeInTheDocument();
    // The year is said only when it is not this year.
    expect(screen.getAllByText(/Bea Lin asked on /)[1]!.textContent).not.toMatch(/\d{4}/);
    expect(screen.getByText('No reply was given.')).toBeInTheDocument();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
