/**
 * AppQueueBlocks: the work list on a narrow screen (under 1024 x 660): the same two groups as blocks, one link each. The link holds the
 * number and the title, then the reason and the bars, so its spoken name starts with the words you see. No preview is drawn; pressing a
 * block opens the request. The pieces shared with `AppQueueBoard` (the new-items line, the page of 25, the group heading) live here.
 *
 * Motion (docs/design/MOTION-and-titles.md, moments 1 and 2) is done by the caller: `wrapTitle` gets the title element and `wrapRow` the
 * row, and each returns them wrapped. Nothing here starts a movement.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ChevronRight20Regular } from '@fluentui/react-icons';
import type { WorkItem } from '@intake/shared/api/workspace';
import { Fragment, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { action, border, text } from '../../theme/semantic.ts';
import { AppButton, AppPagination } from '../common/index.ts';
import { AppDomainBars } from '../progress/index.ts';
import { countsOf, groupsOf, GROUP_PAGE, waitWords } from './waitWords.ts';

export interface QueueListProps {
  /** Every item the server gave, in its order (oldest wait first). Grouped here. */
  items: readonly WorkItem[];
  /** Where a request opens. */
  hrefFor: (item: WorkItem) => string;
  /** "Showing the 200 oldest." The server cut the list. */
  truncated?: boolean | undefined;
  /** Items by somebody else that arrived while the list is open. They wait behind "2 new. Show them." and no row moves. */
  newItems?: { count: number; onShow: () => void; /** A request on screen changed group or reason, or left the list. Says "The list has changed." whether or not there are new ones. */ changed?: boolean | undefined } | undefined;
  /** Moment 1: receives the element that holds the title, returns it wrapped. Starts no movement. */
  wrapTitle?: ((title: ReactElement, item: WorkItem) => ReactNode) | undefined;
  /** Moment 2: receives the row, returns it wrapped. Starts no movement. */
  wrapRow?: ((row: ReactElement, item: WorkItem) => ReactNode) | undefined;
  /** For the days a request has waited. Default: now. */
  now?: Date | undefined;
}

export const GROUPS = [
  { key: 'needsYou', title: 'Needs you', none: 'Nothing needs you right now.' },
  { key: 'waiting', title: 'Waiting on others', none: 'Nobody else is holding a request.' },
] as const;
export type GroupKey = (typeof GROUPS)[number]['key'];

export const ALL_EMPTY = 'Nothing is waiting. New requests that need you appear here.';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.page },
  heading: { ...textStyle.heading, display: 'flex', alignItems: 'baseline', columnGap: density.gap.inline, color: text.primary },
  count: { ...textStyle.body, color: text.muted, fontWeight: tokens.fontWeightRegular },
  none: { ...textStyle.body, color: text.muted, margin: 0, paddingTop: density.gap.tight },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  block: {
    display: 'grid',
    gridTemplateColumns: '1fr auto',
    alignItems: 'center',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
    minHeight: density.size.row,
    paddingBlock: density.pad.rowV,
    paddingInline: density.pad.rowH,
    color: text.primary,
    textDecorationLine: 'none',
    borderBottom: `${tokens.strokeWidthThin} solid ${border.quiet}`,
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: `calc(-1 * ${tokens.strokeWidthThicker})` },
  },
  title: { ...textStyle.body, fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere', color: action.quiet },
  number: { color: text.muted, fontWeight: tokens.fontWeightRegular, marginRight: tokens.spacingHorizontalXS },
  why: { ...textStyle.small, color: text.muted, gridColumn: '1 / 2' },
  bars: { gridColumn: '1 / 2' },
  chevron: { gridColumn: '2 / 3', gridRow: '1 / 4', color: text.muted },
  // Empty, it is a live region that takes no room (and no gap in the column around it).
  note: { ...textStyle.body, color: text.primary, margin: 0, minHeight: 0, ':empty': { position: 'absolute' } },
  truncated: { ...textStyle.small, color: text.muted, margin: 0 },
});

/** The number, a real space, and the title: the link's visible words, and so the start of its spoken name. */
export function RequestWords({ item, wrapTitle }: { item: WorkItem; wrapTitle?: QueueListProps['wrapTitle'] }) {
  const styles = useStyles();
  const title = <span className={styles.title}>{item.title}</span>;
  return (
    <>
      {item.reference ? <span className={mergeClasses(styles.title, styles.number)}>{item.reference}</span> : null}
      {item.reference ? ' ' : null}
      {wrapTitle ? wrapTitle(title, item) : title}
    </>
  );
}

/** The one line that says new items are waiting. A polite status that stays in the page (empty when nothing is new), so a reader hears it. */
export function NewItemsNote({ newItems }: Pick<QueueListProps, 'newItems'>) {
  const styles = useStyles();
  const count = newItems?.count ?? 0;
  return (
    <div role="status" className={styles.note}>
      {newItems && (newItems.changed || count > 0) ? (
        <>
          {newItems.changed ? 'The list has changed.' : `${count} new.`}{' '}
          <AppButton variant="ghost" onClick={newItems.onShow}>
            {newItems.changed ? 'Show it.' : 'Show them.'}
          </AppButton>
        </>
      ) : null}
    </div>
  );
}

export function TruncatedNote({ truncated }: Pick<QueueListProps, 'truncated'>) {
  const styles = useStyles();
  return truncated ? <p className={styles.truncated}>Showing the 200 oldest.</p> : null;
}

export function GroupTitle({ title, count }: { title: string; count: number }) {
  const styles = useStyles();
  return (
    <>
      {title} <span className={styles.count}>{count}</span>
    </>
  );
}

/** Which 25 of a group are shown. A list that gets shorter never leaves the page past its end. */
export function usePage(total: number): { start: number; end: number; pageIndex: number; next: () => void; previous: () => void; paged: boolean; hasNext: boolean } {
  const [asked, setAsked] = useState(0);
  const last = Math.max(0, Math.ceil(total / GROUP_PAGE) - 1);
  const pageIndex = Math.min(asked, last);
  return {
    start: pageIndex * GROUP_PAGE,
    end: Math.min(total, (pageIndex + 1) * GROUP_PAGE),
    pageIndex,
    paged: total > GROUP_PAGE,
    hasNext: pageIndex < last,
    next: () => setAsked(Math.min(pageIndex + 1, last)),
    previous: () => setAsked(Math.max(pageIndex - 1, 0)),
  };
}

export function GroupPages({ label, page, total }: { label: string; page: ReturnType<typeof usePage>; total: number }) {
  if (!page.paged) return null;
  return (
    <AppPagination label={label} noun="requests" pageIndex={page.pageIndex} pageSize={GROUP_PAGE} count={page.end - page.start} total={total} hasNext={page.hasNext} onPrevious={page.previous} onNext={page.next} />
  );
}

function Block({ item, href, wrapTitle, now }: { item: WorkItem; href: string; wrapTitle: QueueListProps['wrapTitle']; now: Date | undefined }) {
  const styles = useStyles();
  const counts = countsOf(item.domains);
  return (
    <Link to={href} className={styles.block}>
      <span>
        <RequestWords item={item} wrapTitle={wrapTitle} />
      </span>
      <span className={styles.why}>{waitWords(item, now)}</span>
      {item.domains?.length ? (
        <span className={styles.bars}>
          <AppDomainBars counts={counts} />
        </span>
      ) : null}
      <ChevronRight20Regular className={styles.chevron} aria-hidden />
    </Link>
  );
}

function BlockGroup({ group, items, page, props }: { group: (typeof GROUPS)[number]; items: WorkItem[]; page: ReturnType<typeof usePage>; props: QueueListProps }) {
  const styles = useStyles();
  const shown = items.slice(page.start, page.end);
  return (
    <section aria-label={group.title}>
      <h2 className={styles.heading}>
        <GroupTitle title={group.title} count={items.length} />
      </h2>
      {items.length === 0 ? (
        <p className={styles.none}>{group.none}</p>
      ) : (
        <ul className={styles.list}>
          {shown.map((item) => {
            const li = (
              <li>
                <Block item={item} href={props.hrefFor(item)} wrapTitle={props.wrapTitle} now={props.now} />
              </li>
            );
            return <Fragment key={item.id}>{props.wrapRow ? props.wrapRow(li, item) : li}</Fragment>;
          })}
        </ul>
      )}
      <GroupPages label={`${group.title} pages`} page={page} total={items.length} />
    </section>
  );
}

export function AppQueueBlocks(props: QueueListProps) {
  const styles = useStyles();
  const groups = groupsOf(props.items);
  const needsPage = usePage(groups.needsYou.length);
  const waitingPage = usePage(groups.waiting.length);
  const none = props.items.length === 0;
  return (
    <div className={styles.stack}>
      <NewItemsNote newItems={props.newItems} />
      {none ? (
        <p className={styles.none}>{ALL_EMPTY}</p>
      ) : (
        <>
          <BlockGroup group={GROUPS[0]} items={groups.needsYou} page={needsPage} props={props} />
          <BlockGroup group={GROUPS[1]} items={groups.waiting} page={waitingPage} props={props} />
        </>
      )}
      <TruncatedNote truncated={props.truncated} />
    </div>
  );
}
