import type { DomainState, WorkItem } from '@intake/shared/api/workspace';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppQueueBlocks } from './AppQueueBlocks.tsx';
import { AppQueueBoard } from './AppQueueBoard.tsx';
import type { QueueGroup, QueueRow } from './AppQueueBlocks.tsx';
import { rulesFor } from '../../test/cssOf.ts';
import { countsOf, groupsOf, waitWords, whyWords, workGroups, type WorkRow } from './waitWords.ts';

const NOW = new Date('2026-12-23T12:00:00.000Z');
const daysAgo = (n: number): string => new Date(NOW.getTime() - n * 864e5).toISOString();
const dom = (domain: string, label: string, state: DomainState['state'], extra: Partial<DomainState> = {}): DomainState => ({ domain, label, state, since: daysAgo(5), ...extra });

const item = (id: string, extra: Partial<WorkItem> = {}): WorkItem => ({
  id,
  typeId: 'it',
  reference: `ITR-2026-${id.padStart(4, '0')}`,
  title: `Request number ${id}`,
  submitterName: 'Sam Ortiz',
  stage: { id: 'triage', label: 'With the coordinator' },
  assignedToMe: false,
  stageEnteredAt: daysAgo(5),
  ageDays: 5,
  updatedAt: daysAgo(1),
  version: 1,
  attentionReason: 'Unassigned',
  routedDomains: [],
  group: 'needsYou',
  why: { kind: 'chooseReviewers', answered: false },
  since: daysAgo(5),
  ...extra,
}) as WorkItem;

const WAITING = item('2', {
  group: 'waiting',
  why: { kind: 'waitingDomains' },
  domains: [dom('security', 'Security', 'waiting'), dom('legal', 'Legal', 'working'), dom('data', 'Data', 'waiting'), dom('privacy', 'Privacy', 'signedOff')],
});
const ITEMS: WorkItem[] = [item('1', { why: { kind: 'conflict' } }), WAITING, item('3', { why: { kind: 'chooseBody' }, domains: [dom('security', 'Security', 'signedOff')] })];
const href = (i: WorkItem): string => `/submissions/${i.id}/workspace`;

describe('waitWords', () => {
  it('names who a request waits for, and how long, from the data alone', () => {
    expect(waitWords(WAITING, NOW)).toBe('Waiting for Security and 2 others, 5 days');
  });

  it('names one, or two, domains in full', () => {
    const one = item('4', { group: 'waiting', why: { kind: 'waitingDomains' }, domains: [dom('security', 'Security', 'waiting'), dom('legal', 'Legal', 'signedOff')] });
    expect(waitWords(one, NOW)).toBe('Waiting for Security, 5 days');
    const two = item('5', { group: 'waiting', why: { kind: 'waitingDomains' }, domains: [dom('security', 'Security', 'working'), dom('legal', 'Legal', 'again')] });
    expect(waitWords(two, NOW)).toBe('Waiting for Security and Legal, 5 days');
  });

  it('says one day, and today, in words', () => {
    expect(waitWords({ ...WAITING, since: daysAgo(1) }, NOW)).toBe('Waiting for Security and 2 others, 1 day');
    expect(waitWords({ ...WAITING, since: daysAgo(0) }, NOW)).toBe('Waiting for Security and 2 others, today');
  });

  it('says who else is holding it: the requester, or a governance body', () => {
    expect(waitWords(item('6', { group: 'waiting', why: { kind: 'waitingRequester' }, submitterName: 'Sam Ortiz' }), NOW)).toBe('Waiting for Sam Ortiz, 5 days');
    expect(waitWords(item('7', { group: 'waiting', why: { kind: 'waitingGovernance', body: 'EAC' } }), NOW)).toBe('Waiting for EAC, 5 days');
  });

  it('says what the coordinator is to do, without a time', () => {
    expect(waitWords(item('8', { why: { kind: 'conflict' } }), NOW)).toBe('The answer and the text disagree');
    expect(waitWords(item('8', { why: { kind: 'flag', domain: 'legal', label: 'Legal' } }), NOW)).toBe('Legal says it is not for them');
    expect(waitWords(item('8', { why: { kind: 'chooseReviewers', answered: true } }), NOW)).toBe('Sam Ortiz answered. Choose who reviews it');
    expect(waitWords(item('8', { why: { kind: 'chooseReviewers', answered: false } }), NOW)).toBe('Choose who reviews it');
    expect(waitWords(item('8', { why: { kind: 'chooseBody' } }), NOW)).toBe('All signed off. Choose who decides');
    expect(waitWords(item('8', { why: { kind: 'assessment' } }), NOW)).toBe('Being assessed');
  });

  it('never says a request is late', () => {
    for (const i of [WAITING, ...ITEMS, item('9', { since: daysAgo(400), group: 'waiting', why: { kind: 'waitingRequester' } })]) {
      expect(`${waitWords(i, NOW)} ${whyWords(i)}`).not.toMatch(/late|overdue|behind|delay/i);
    }
  });

  it('has a sentence even when no domain is open', () => {
    expect(waitWords(item('10', { group: 'waiting', why: { kind: 'waitingDomains' }, domains: [dom('a', 'A', 'signedOff')] }), NOW)).toBe('Waiting for the IT domains, 5 days');
  });
});

describe('countsOf and groupsOf', () => {
  it('counts the states of the domains for the bars', () => {
    expect(countsOf(WAITING.domains)).toEqual({ signedOff: 1, working: 1, waiting: 2, again: 0 });
    expect(countsOf(undefined)).toEqual({ signedOff: 0, working: 0, waiting: 0, again: 0 });
  });

  it('splits into the two groups, keeping the order the server gave (oldest first)', () => {
    const g = groupsOf(ITEMS);
    expect(g.needsYou.map((i) => i.id)).toEqual(['1', '3']);
    expect(g.waiting.map((i) => i.id)).toEqual(['2']);
  });
});

type Extra = { items?: WorkItem[]; wrapRow?: (row: ReactElement<Record<string, unknown>>, r: WorkRow) => ReactNode; wrapTitle?: (title: ReactElement<{ className?: string | undefined }>, r: WorkRow) => ReactNode; truncated?: boolean; newItems?: React.ComponentProps<typeof AppQueueBlocks>['newItems']; selectedId?: string; onSelect?: (r: WorkRow) => void; open?: (r: WorkRow, href: string) => void };
const hrefOf = (r: WorkRow): string => href(r.item);
const board = ({ items = ITEMS, ...props }: Extra = {}) =>
  renderWithProviders(<main><AppQueueBoard groups={workGroups(items, NOW)} hrefFor={hrefOf} {...props} /></main>);
const blocks = ({ items = ITEMS, ...props }: Extra = {}) => {
  const { selectedId, onSelect, ...own } = props;
  void selectedId;
  void onSelect;
  return renderWithProviders(<main><AppQueueBlocks groups={workGroups(items, NOW)} hrefFor={hrefOf} {...own} /></main>);
};

describe.each([
  ['AppQueueBoard', board],
  ['AppQueueBlocks', blocks],
] as const)('%s: both layouts', (_name, draw) => {
  it('has two groups with their counts, "Needs you" first', () => {
    draw();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Needs you 2', 'Waiting on others 1']);
  });

  it('is one link per request holding the number and the title, and its name starts with the visible words', () => {
    draw();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(3);
    const first = screen.getByRole('link', { name: /^ITR-2026-0001 Request number 1/ });
    expect(first).toHaveAttribute('href', '/submissions/1/workspace');
    expect(first.textContent).toMatch(/^ITR-2026-0001\s+Request number 1/);
  });

  it('says why each request is here, in one line, and for a wait, for whom and how long', () => {
    draw();
    expect(screen.getByText('The answer and the text disagree')).toBeInTheDocument();
    expect(screen.getByText('Waiting for Security and 2 others, 5 days')).toBeInTheDocument();
    expect(screen.getByText('All signed off. Choose who decides')).toBeInTheDocument();
  });

  it('draws the progress of a request that has domains, as one picture with one sentence, and none for one without', () => {
    draw();
    expect(screen.getByRole('img', { name: '4 IT domains: 1 signed off, 1 working on it, 2 waiting' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '1 IT domain: 1 signed off' })).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('an empty group says what is true for the list shown: of everybody\'s, or of the person\'s own', () => {
    expect(workGroups([], NOW).map((g) => g.none)).toEqual(['Nothing needs you right now.', 'Nothing is waiting on others.']);
    expect(workGroups([], NOW, true).map((g) => g.none)).toEqual(['None of yours needs you right now.', 'None of yours waits for others.']);
  });

  it('says in words when a group is empty, and when everything is', () => {
    const a = draw({ items: [WAITING] });
    expect(screen.getByText('Nothing needs you right now.')).toBeInTheDocument();
    a.unmount();
    const b = draw({ items: [ITEMS[0] as WorkItem] });
    expect(screen.getByText('Nothing is waiting on others.')).toBeInTheDocument();
    b.unmount();
    draw({ items: [] });
    expect(screen.getByText('Nothing is waiting. New requests that need you appear here.')).toBeInTheDocument();
  });

  it('says "Showing the 200 oldest." only when the server cut the list', () => {
    const a = draw({ truncated: true });
    expect(screen.getByText('Showing the 200 oldest.')).toBeInTheDocument();
    a.unmount();
    draw();
    expect(screen.queryByText(/Showing the 200 oldest/)).toBeNull();
  });

  it('never moves rows under a reader: new items by somebody else wait behind "2 new. Show them."', async () => {
    const user = userEvent.setup();
    const onShow = vi.fn();
    draw({ newItems: { count: 2, onShow } });
    const note = screen.getByRole('status');
    expect(note).toHaveTextContent('2 new. Show them.');
    await user.click(within(note).getByRole('button', { name: 'Show them.' }));
    expect(onShow).toHaveBeenCalledTimes(1);
  });

  it('when requests on screen changed or left, says so in the same line: "The list has changed. Show it."', async () => {
    const user = userEvent.setup();
    const onShow = vi.fn();
    draw({ newItems: { count: 1, changed: true, onShow } });
    const note = screen.getByRole('status');
    expect(note).toHaveTextContent('The list has changed. Show it.');
    expect(note).not.toHaveTextContent('new.');
    await user.click(within(note).getByRole('button', { name: 'Show it.' }));
    expect(onShow).toHaveBeenCalledTimes(1);
  });

  it('hands the row and the title to the wrappers for motion, and starts no movement itself', () => {
    const wrapRow = vi.fn((row: ReactNode, i: WorkRow) => <Fragment key={i.id}>{row}</Fragment>);
    const wrapTitle = vi.fn((title: ReactNode, i: WorkRow) => <span data-testid={`t-${i.id}`}>{title}</span>);
    const { container } = draw({ wrapRow, wrapTitle });
    expect(wrapRow).toHaveBeenCalledTimes(3);
    expect(wrapTitle.mock.calls.map((c) => (c[1] as WorkRow).id).sort()).toEqual(['1', '2', '3']);
    expect(within(screen.getByTestId('t-1')).getByText('Request number 1')).toBeInTheDocument();
    expect(container.querySelector('[style*="view-transition"]')).toBeNull();
  });

  it('a plain press goes to `open` instead of the link, and a press with a modifier key does not', async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    draw({ open });
    await user.click(screen.getByRole('link', { name: /^ITR-2026-0001 / }));
    expect(open).toHaveBeenCalledTimes(1);
    expect((open.mock.calls[0] as [WorkRow, string])[1]).toBe('/submissions/1/workspace');
    await user.keyboard('{Control>}');
    await user.click(screen.getByRole('link', { name: /^ITR-2026-0002 / }));
    await user.keyboard('{/Control}');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('shows 25 of a group at a time, with Previous and Next', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 30 }, (_, n) => item(String(n + 10), { why: { kind: 'conflict' } }));
    draw({ items: many });
    expect(screen.getAllByRole('link')).toHaveLength(25);
    await user.click(screen.getByRole('button', { name: /Next page/ }));
    expect(screen.getAllByRole('link')).toHaveLength(5);
  });

  it('has no axe violations', async () => {
    const { container } = draw({ newItems: { count: 2, onShow: () => undefined }, truncated: true });
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('AppQueueBoard: keys and the preview', () => {
  it('moves between requests with Up and Down, across both groups, and stops at the ends', async () => {
    const user = userEvent.setup();
    board();
    const [a, b, c] = screen.getAllByRole('link') as [HTMLElement, HTMLElement, HTMLElement];
    a.focus();
    await user.keyboard('{ArrowDown}');
    expect(b).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(c).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(c).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(a).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(a).toHaveFocus();
  });

  it('opens the request with Enter (the link does it)', async () => {
    const user = userEvent.setup();
    const click = vi.fn((e: Event) => e.preventDefault());
    board();
    const a = screen.getAllByRole('link')[0] as HTMLElement;
    a.addEventListener('click', click);
    a.focus();
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalled();
  });

  it('selects a request for the preview when its link is focused or its row is pressed, and marks it as current', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    board({ onSelect, selectedId: '2' });
    expect(screen.getByRole('link', { name: /^ITR-2026-0002/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: /^ITR-2026-0001/ })).not.toHaveAttribute('aria-current');
    (screen.getAllByRole('link')[0] as HTMLElement).focus();
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id: '1' }));
    await user.click(screen.getByText('Waiting for Security and 2 others, 5 days'));
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id: '2' }));
  });

  it('is a table a screen reader can read: a name, column headers kept out of sight, the request as the row header', () => {
    board();
    const tables = screen.getAllByRole('table');
    expect(tables.length).toBeGreaterThan(0);
    expect(within(tables[0] as HTMLElement).getAllByRole('rowheader').length).toBeGreaterThanOrEqual(3);
    expect(within(tables[0] as HTMLElement).getAllByRole('columnheader').map((h) => h.textContent)).toContain('Request');
    expect(within(tables[0] as HTMLElement).getAllByRole('columnheader').map((h) => h.textContent)).toContain('Progress');
  });
});

describe('AppQueueBlocks: a narrow screen', () => {
  it('is a list of blocks, one link each, with no table and no preview selection', () => {
    blocks();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('listitem').length).toBe(3);
  });
});

describe('a list of plain rows: not only the work list', () => {
  const rows: QueueRow[] = [
    { id: 'a', title: 'Visitor badge printers', reference: 'ITR-2026-0009', words: 'Asked 3 days ago', domains: [{ state: 'waiting' }] },
    { id: 'b', title: 'Survey licences', words: 'Asked today' },
  ];
  const groups = [{ key: 'needs', title: 'Needs you', none: 'Nothing needs you right now.', rows }];

  it.each([
    ['AppQueueBoard', (g: QueueGroup[]) => renderWithProviders(<main><AppQueueBoard groups={g} hrefFor={(i: QueueRow) => `/r/${i.id}`} /></main>)],
    ['AppQueueBlocks', (g: QueueGroup[]) => renderWithProviders(<main><AppQueueBlocks groups={g} hrefFor={(i: QueueRow) => `/r/${i.id}`} /></main>)],
  ] as const)('%s: one line, one height: the legend at rest, the note in its place, and no gap when there is neither', (_n, draw2) => {
    const withBars = groups.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, domains: [{ domain: 'security', label: 'Security', state: 'pending' as const }] })) }));
    const a = draw2(withBars as never);
    const line = screen.getByRole('status');
    expect(line).toHaveTextContent('Each bar is one IT domain. Green means signed off.');
    const r1 = rulesFor(line);
    expect(r1.some((r) => /min-height:\s*(?!0)/.test(r.css))).toBe(true);
    expect(r1.some((r) => /position:\s*absolute/.test(r.css))).toBe(false);
    a.unmount();
    draw2(groups.map((g) => ({ ...g, rows: g.rows.map((r) => ({ id: r.id, title: r.title, words: r.words })) })));
    const none = screen.getByRole('status');
    expect(none).toBeEmptyDOMElement();
    expect(rulesFor(none).some((r) => /position:\s*absolute/.test(r.css))).toBe(true);
  });

  it('one-column rows say who holds a request only when a colleague does; the desk table does not repeat it', () => {
    const rowsH: QueueRow[] = [
      { id: 'a', title: 'Held', words: 'Asked today', holder: 'Rae Kim' },
      { id: 'b', title: 'Free', words: 'Asked today' },
    ];
    const gs = [{ key: 'n', title: 'Needs you', none: 'x', rows: rowsH }];
    const a = renderWithProviders(<main><AppQueueBlocks groups={gs} hrefFor={(r: QueueRow) => `/r/${r.id}`} /></main>);
    expect(screen.getByText('Asked today · Assigned to Rae Kim')).toBeInTheDocument();
    expect(screen.getAllByText('Asked today')).toHaveLength(1);
    a.unmount();
    renderWithProviders(<main><AppQueueBoard groups={gs} hrefFor={(r: QueueRow) => `/r/${r.id}`} /></main>);
    expect(screen.queryByText(/Rae Kim/)).toBeNull();
  });
});

