// S21 (ARCH-all-screens screens 4 and 5, ADR-S2, D-100): the one line on where a request is, and the picture of it.
import { render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { domainProgress } from './domainProgress.ts';
import { AppRequestLanes, type AppRequestLanesProps } from './AppRequestLanes.tsx';
import { whereLine, type WhereInput } from './whereLine.ts';

const NOW = new Date('2026-12-23T12:00:00Z');
const was = process.env['TZ'];
beforeAll(() => {
  process.env['TZ'] = 'UTC';
});
afterAll(() => {
  if (was === undefined) delete process.env['TZ'];
  else process.env['TZ'] = was;
});

const line = (i: WhereInput) => whereLine(i, NOW);

describe('whereLine: every stage says where it is and what comes next', () => {
  it('a draft: questions left, or ready, or not known', () => {
    expect(line({ stageId: 'draft', left: 4 })).toEqual({ now: 'Draft. 4 questions left.', next: 'Next, finish the questions, then check and send.' });
    expect(line({ stageId: 'draft', left: 1 }).now).toBe('Draft. 1 question left.');
    expect(line({ stageId: 'draft', left: 0 })).toEqual({ now: 'Draft. Ready to check and send.', next: 'Next, check and send it.' });
    expect(line({ stageId: 'draft' })).toEqual({ now: 'Draft. Not sent yet.', next: 'Next, check and send it.' });
  });

  it('just sent, and with the intake coordinator for a while', () => {
    expect(line({ stageId: 'triage', movedAt: '2026-12-23T08:00:00Z' })).toEqual({
      now: 'With the intake coordinator, today.',
      next: 'Next, they decide who reviews it. They may ask you for more.',
    });
    expect(line({ stageId: 'triage', movedAt: '2026-12-20T08:00:00Z' }).now).toBe('With the intake coordinator, 3 days ago.');
    expect(line({ stageId: 'triage', movedAt: '2026-12-22T08:00:00Z' }).now).toBe('With the intake coordinator, 1 day ago.');
    expect(line({ stageId: 'triage' }).now).toBe('With the intake coordinator.');
    expect(line({ stageId: 'assessment' })).toEqual({ now: 'Being assessed by the intake coordinator.', next: 'Next, they decide which IT domains review it.' });
  });

  it('a named analyst is said instead of the intake coordinator', () => {
    expect(line({ stageId: 'triage', holder: 'Bea Lin' }).now).toBe('With Bea Lin.');
    expect(line({ stageId: 'assessment', holder: 'Bea Lin' }).now).toBe('Being assessed by Bea Lin.');
  });

  it('more information asked: who, how many, when; and without those fields', () => {
    expect(line({ stageId: 'moreInfo', asked: { by: 'Ada Park', questions: 2, at: '2026-12-23T07:00:00Z' } })).toEqual({
      now: 'Ada Park asked you 2 questions, today.',
      next: 'The request waits until you answer.',
    });
    expect(line({ stageId: 'moreInfo', asked: { questions: 1, at: '2026-12-21T07:00:00Z' } }).now).toBe('You were asked 1 question, 2 days ago.');
    expect(line({ stageId: 'moreInfo' })).toEqual({ now: 'You were asked for more information.', next: 'The request waits until you answer.' });
  });

  it('domain reviews with none, some, and all signed off, and with one domain', () => {
    expect(line({ stageId: 'domainReview', domains: { total: 3, signedOff: 0 } })).toEqual({
      now: 'With 3 IT domains, none signed off yet.',
      next: 'Next, a governance body decides.',
    });
    expect(line({ stageId: 'domainReview', domains: { total: 3, signedOff: 2 } }).now).toBe('With 3 IT domains, 2 signed off.');
    expect(line({ stageId: 'domainReview', domains: { total: 3, signedOff: 3 } })).toEqual({
      now: 'With 3 IT domains, all signed off.',
      next: 'Next, the intake coordinator sends it to governance.',
    });
    expect(line({ stageId: 'domainReview', domains: { total: 1, signedOff: 0 } }).now).toBe('With 1 IT domain, not signed off yet.');
    expect(line({ stageId: 'domainReview', domains: { total: 1, signedOff: 1 } }).now).toBe('With 1 IT domain, signed off.');
  });

  it('an older type that routes no domains is still in review, in words that are true', () => {
    expect(line({ stageId: 'domainReview' })).toEqual({ now: 'Being reviewed.', next: 'Next, a governance body decides.' });
    expect(line({ stageId: 'domainReview', domains: { total: 0, signedOff: 0 } }).now).toBe('Being reviewed.');
  });

  it('governance names the body when the server sends it (D-100), and says only "governance" when it does not', () => {
    expect(line({ stageId: 'governance', governanceBody: 'EAC' })).toEqual({ now: 'With governance (EAC).', next: 'Next, you read the decision here.' });
    expect(line({ stageId: 'governance' }).now).toBe('With governance.');
    expect(line({ stageId: 'governance', governanceBody: '  ' }).now).toBe('With governance.');
    expect(line({ stageId: 'governance', governanceBody: 'EAC', movedAt: '2026-12-20T08:00:00Z' }).now).toBe('With governance (EAC), 3 days ago.');
  });

  it('decided: the outcome, the body and the day when they are known, and less when they are not', () => {
    expect(line({ stageId: 'decided', decision: { outcome: 'Approved', body: 'EAC', on: '2026-12-20T10:00:00Z' } })).toEqual({ now: 'Approved by EAC on December 20.', next: '' });
    expect(line({ stageId: 'decided', decision: { outcome: 'Declined', body: 'EAC', on: '2026-12-20T10:00:00Z' } }).now).toBe('Declined by EAC on December 20.');
    expect(line({ stageId: 'decided', decision: { outcome: 'Approved', on: '2026-12-20T10:00:00Z' } }).now).toBe('Approved on December 20.');
    expect(line({ stageId: 'decided', decision: { outcome: 'Approved' } }).now).toBe('Approved.');
    expect(line({ stageId: 'decided' })).toEqual({ now: 'Decided.', next: '' });
  });

  it('decided in an earlier year says the year (en-US)', () => {
    expect(line({ stageId: 'decided', decision: { outcome: 'Approved', on: '2025-03-02T10:00:00Z' } }).now).toBe('Approved on March 2, 2025.');
  });

  it("not taken forward gives the reason in the person's own words; withdrawn is final", () => {
    expect(line({ stageId: 'disqualified', disqualified: { reason: 'Out of scope' } })).toEqual({ now: 'Not taken forward.', next: '“Out of scope”' });
    expect(line({ stageId: 'disqualified' })).toEqual({ now: 'Not taken forward.', next: '' });
    expect(line({ stageId: 'withdrawn' })).toEqual({ now: 'Withdrawn.', next: 'Nothing more happens.' });
  });

  it('reopened with a reason: the reason is in the line, in quotes; without one the line is as before', () => {
    expect(line({ stageId: 'assessment', reopened: { reason: 'New facts.' } }).now).toBe('Reopened. It is with the intake coordinator again. \u201CNew facts.\u201D');
    expect(line({ stageId: 'assessment', reopened: { reason: '  ' } }).now).toBe('Reopened. It is with the intake coordinator again.');
  });

  it('reopened: said so, whatever the domains were before', () => {
    expect(line({ stageId: 'assessment', reopened: true })).toEqual({ now: 'Reopened. It is with the intake coordinator again.', next: 'Next, they decide who reviews it.' });
    expect(line({ stageId: 'triage', reopened: true }).now).toBe('Reopened. It is with the intake coordinator again.');
    // Once it is back in domain review the domains are the news.
    expect(line({ stageId: 'domainReview', reopened: true, domains: { total: 2, signedOff: 1 } }).now).toBe('With 2 IT domains, 1 signed off.');
  });

  it('a stage this file does not know says its own label, and nothing invented', () => {
    expect(line({ stageId: 'legalHold', stageLabel: 'On legal hold' })).toEqual({ now: 'On legal hold.', next: '' });
    expect(line({ stageId: 'legalHold' })).toEqual({ now: 'In progress.', next: '' });
  });

  it('never says a flag, a score, a rule, or an unchecked draft, whatever it is given', () => {
    const all = [
      line({ stageId: 'domainReview', domains: { total: 2, signedOff: 1 } }),
      line({ stageId: 'governance', governanceBody: 'EAC' }),
      line({ stageId: 'moreInfo', asked: { by: 'A', questions: 2 } }),
    ];
    for (const l of all) expect(`${l.now} ${l.next}`).not.toMatch(/flag|score|\brule|draft|misrout|\bAI\b/i);
  });
});

type Review = Parameters<typeof domainProgress>[0]['reviews'][number];
const names = ['Security', 'Legal', 'Compliance', 'Privacy', 'Architecture', 'Data'];
const routing = (n: number) => names.slice(0, n).map((label) => ({ domain: label.toLowerCase(), label, routed: true, reason: `${label} reviews it` }));
const review = (label: string, over: Partial<Review> = {}): Review => ({ domain: label.toLowerCase(), label, status: 'awaiting', ...over });

const saved = (label: string) => ({ requirementId: `${label}.1`, domain: label.toLowerCase(), label, state: 'inProgress' as const, reason: '' });

function lanes(n: number, reviews: Review[], over: Partial<AppRequestLanesProps> = {}, items = [saved('Legal')]) {
  const { rows } = domainProgress({ routing: routing(n), reviews, items });
  return <AppRequestLanes rows={rows} stageId="domainReview" sentOn="2026-12-10T10:00:00Z" now={NOW} {...over} />;
}

describe('AppRequestLanes: sent, one track per domain, then governance and decided', () => {
  it.each([0, 1, 6])('works with %i domains, and passes axe', async (n) => {
    const reviews = names
      .slice(0, n)
      .map((l, i) => review(l, i === 0 ? { status: 'signedOff', signedOffAt: '2026-12-20T10:00:00Z' } : i === 1 ? { openedAt: '2026-12-21T10:00:00Z' } : {}));
    const { container } = render(lanes(n, reviews));
    expect(screen.getByText('Sent')).toBeInTheDocument();
    expect(screen.queryAllByRole('listitem').length).toBeGreaterThanOrEqual(n);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says each state in words, never by the shape alone: asked N days ago, working, signed off, needs another look', () => {
    const reviews = [
      review('Security', { status: 'signedOff', signedOffAt: '2026-12-20T10:00:00Z' }),
      review('Legal'),
      review('Compliance', { openedAt: '2026-12-18T10:00:00Z' }),
      review('Privacy', { status: 'needsReReview' }),
    ];
    render(lanes(4, reviews));
    const list = screen.getByRole('list', { name: 'IT domains' });
    const item = (name: string) => within(list).getByText(name).closest('li') as HTMLElement;
    expect(item('Security')).toHaveTextContent('Signed off December 20');
    expect(item('Legal')).toHaveTextContent('Working on it');
    expect(item('Compliance')).toHaveTextContent('Asked 5 days ago');
    expect(item('Privacy')).toHaveTextContent('Needs another look');
  });

  it('reads in order: sent, domains, governance, decided', () => {
    const { container } = render(lanes(2, [review('Security'), review('Legal')]));
    const order = Array.from(container.querySelectorAll('[data-stop], [aria-label="IT domains"]')).map((e) => e.getAttribute('data-stop') ?? 'domains');
    expect(order).toEqual(['sent', 'domains', 'governance', 'decided']);
  });

  it('Sent says its day under it, and the stops say only their name: no "Not yet", no "Done"', () => {
    render(lanes(1, [review('Security')]));
    expect(screen.getByText('December 10')).toBeInTheDocument();
    expect(screen.queryByText(/Not yet|Done/)).toBeNull();
    expect(screen.getByText('Governance')).toBeInTheDocument();
    expect(screen.getByText('Decided')).toBeInTheDocument();
  });

  it('prints no reason under a row; a row with a sign-off comment or a withdrawn sign-off says "Comment"', () => {
    const { rows } = domainProgress({
      routing: [
        { domain: 'security', label: 'Security', routed: true, reason: 'Security reviews it' },
        { domain: 'legal', label: 'Legal', routed: true, reason: 'Legal reviews it' },
      ],
      reviews: [review('Security', { status: 'signedOff', signedOffAt: '2026-12-20T10:00:00Z', comment: 'Fine by us' }), review('Legal')],
    });
    render(<AppRequestLanes rows={rows} stageId="domainReview" now={NOW} />);
    expect(screen.queryByText('Security reviews it')).toBeNull();
    expect(screen.queryByText('“Fine by us”')).toBeNull();
    const list = screen.getByRole('list', { name: 'IT domains' });
    expect(within(list).getByText('Security').closest('li')).toHaveTextContent('Comment');
    expect(within(list).getByText('Legal').closest('li')).not.toHaveTextContent('Comment');
  });

  it('nine domains: one short row each, and axe is clean', async () => {
    const nine = ['AI', 'Applications', 'Architecture', 'Compliance', 'Data', 'Innovation', 'Legal', 'Project Management', 'Security'];
    const { rows } = domainProgress({
      routing: nine.map((label) => ({ domain: label.toLowerCase(), label, routed: true, reason: '' })),
      reviews: nine.map((l) => review(l, { openedAt: '2026-12-18T10:00:00Z' })),
    });
    const { container } = render(<AppRequestLanes rows={rows} stageId="domainReview" now={NOW} />);
    expect(within(screen.getByRole('list', { name: 'IT domains' })).getAllByRole('listitem')).toHaveLength(9);
    expect(screen.getAllByText('Asked 5 days ago')).toHaveLength(9);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('a request that was not taken forward has no governance or decided stop', () => {
    render(lanes(1, [review('Security')], { stageId: 'disqualified' }));
    expect(screen.queryByText('Governance')).toBeNull();
    expect(screen.queryByText('Decided')).toBeNull();
  });
});

describe('domainProgress: "Working on it" is saved work, and nothing else', () => {
  it('a domain that was asked (openedAt, awaiting) with nothing saved is "Not started"', () => {
    const { rows } = domainProgress({ routing: routing(1), reviews: [review('Security', { openedAt: '2026-12-21T10:00:00Z' })] });
    expect(rows[0]).toMatchObject({ status: 'Not started', state: 'waiting' });
  });
  it('the same domain with saved work says so', () => {
    const { rows } = domainProgress({ routing: routing(1), reviews: [review('Security', { openedAt: '2026-12-21T10:00:00Z' })], items: [saved('Security')] });
    expect(rows[0]).toMatchObject({ status: 'Working on it', state: 'working' });
  });
});

describe("whereLine counts calendar days in the reader's zone", () => {
  it('11 pm yesterday is 1 day ago at 9 am, and 9 am today is today', () => {
    const morning = new Date('2026-12-23T09:00:00Z');
    expect(whereLine({ stageId: 'triage', movedAt: '2026-12-22T23:00:00Z' }, morning).now).toBe('With the intake coordinator, 1 day ago.');
    expect(whereLine({ stageId: 'triage', movedAt: '2026-12-23T00:30:00Z' }, morning).now).toBe('With the intake coordinator, today.');
  });
  it('the decision date (a calendar day, YYYY-MM-DD) never moves to another day', () => {
    expect(whereLine({ stageId: 'decided', decision: { outcome: 'Approved', body: 'EAC', on: '2026-12-20' } }, NOW).now).toBe('Approved by EAC on December 20.');
  });
});

describe('domainProgress keeps what the PDF reads', () => {
  it('each row still carries its status words, and now also its state', () => {
    const { rows } = domainProgress({
      routing: routing(3),
      reviews: [review('Security', { status: 'signedOff', signedOffAt: '2026-12-20T10:00:00Z' }), review('Legal')],
      items: [saved('Legal')],
    });
    expect(rows.map((r) => [r.status, r.state])).toEqual([
      ['Signed off on 20 December', 'signedOff'],
      ['Working on it', 'working'],
      ['Not started', 'waiting'],
    ]);
  });
  it('a review that needs another look is "again"', () => {
    const { rows } = domainProgress({ routing: routing(1), reviews: [review('Security', { status: 'needsReReview' })] });
    expect(rows[0]).toMatchObject({ status: 'Needs another look', state: 'again' });
  });
});
