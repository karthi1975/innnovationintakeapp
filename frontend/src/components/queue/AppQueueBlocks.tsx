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
import { Fragment, useState, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { action, border, text } from '../../theme/semantic.ts';
import { AppButton, AppPagination } from '../common/index.ts';
import { AppDomainBars } from '../progress/index.ts';
import { countsOf, GROUP_PAGE } from './waitWords.ts';

/**
 * One row of a list, whatever the list is: the request's number and title, the domains for the bars, and the line under the title.
 * The caller works out `words` ("Waiting for Security and 2 others, 5 days"); this part draws what it is given.
 */
export interface QueueRow {
  id: string;
  title: string;
  reference?: string | undefined;
  /** For the bars. Only the state of each is read. */
  domains?: readonly { state: 'signedOff' | 'working' | 'waiting' | 'again' }[] | undefined;
  words: string;
}

/** One group of rows: "Needs you", "Waiting on others". `none` is said when it is empty. */
export interface QueueGroup<R extends QueueRow = QueueRow> {
  key: string;
  title: string;
  none: string;
  /** Hide the heading from sight; it stays the list's name for a screen reader. For a group a page already names (a fold). */
  titleUnseen?: boolean | undefined;
  rows: readonly R[];
}

export interface QueueListProps<R extends QueueRow = QueueRow> {
  /** The groups, in the order shown. Each is in the order the server gave (oldest first). */
  groups: readonly QueueGroup<R>[];
  /** Where a row opens. */
  hrefFor: (row: R) => string;
  /** Said when every group is empty. */
  emptyText?: string | undefined;
  /** "Showing the 200 oldest." The server cut the list. */
  truncated?: boolean | undefined;
  /** Items by somebody else that arrived while the list is open. They wait behind "2 new. Show them." and no row moves. */
  newItems?: { count: number; onShow: () => void; /** A request on screen changed group or reason, or left the list. Says "The list has changed." whether or not there are new ones. */ changed?: boolean | undefined } | undefined;
  /** Moment 1: receives the element that holds the title, returns it wrapped. Starts no movement. */
  wrapTitle?: ((title: ReactElement<{ className?: string | undefined }>, row: R) => ReactNode) | undefined;
  /** Moment 2: receives the row, returns it wrapped. Starts no movement. */
  wrapRow?: ((row: ReactElement<Record<string, unknown>>, item: R) => ReactNode) | undefined;
  /**
   * A plain press on a row's link goes here instead of following the link (so the caller can start the travelling title). A press with a
   * modifier key, or a middle click, still follows the link. Absent: the link is followed.
   */
  open?: ((row: R, href: string) => void) | undefined;
}

/** The click handler for a row's link: plain presses go to `open`, the rest to the browser. */
export function openOnPlainClick<R extends QueueRow>(open: QueueListProps<R>['open'], row: R, href: string): ((e: MouseEvent<HTMLAnchorElement>) => void) | undefined {
  if (!open) return undefined;
  return (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    open(row, href);
  };
}

export const ALL_EMPTY = 'Nothing is waiting. New requests that need you appear here.';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.page },
  unseen: visuallyHidden,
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
export function RequestWords<R extends QueueRow>({ row, wrapTitle }: { row: R; wrapTitle?: QueueListProps<R>['wrapTitle'] }) {
  const styles = useStyles();
  const title = <span className={styles.title}>{row.title}</span>;
  return (
    <>
      {row.reference ? <span className={mergeClasses(styles.title, styles.number)}>{row.reference}</span> : null}
      {row.reference ? ' ' : null}
      {wrapTitle ? wrapTitle(title, row) : title}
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

function Block<R extends QueueRow>({ row, href, props }: { row: R; href: string; props: QueueListProps<R> }) {
  const styles = useStyles();
  return (
    <Link to={href} className={styles.block} onClick={openOnPlainClick(props.open, row, href)}>
      <span>
        <RequestWords row={row} wrapTitle={props.wrapTitle} />
      </span>
      <span className={styles.why}>{row.words}</span>
      {row.domains?.length ? (
        <span className={styles.bars}>
          <AppDomainBars counts={countsOf(row.domains)} />
        </span>
      ) : null}
      <ChevronRight20Regular className={styles.chevron} aria-hidden />
    </Link>
  );
}

function BlockGroup<R extends QueueRow>({ group, props }: { group: QueueGroup<R>; props: QueueListProps<R> }) {
  const styles = useStyles();
  const page = usePage(group.rows.length);
  const shown = group.rows.slice(page.start, page.end);
  return (
    <section aria-label={group.title}>
      <h2 className={mergeClasses(styles.heading, group.titleUnseen && styles.unseen)}>
        <GroupTitle title={group.title} count={group.rows.length} />
      </h2>
      {group.rows.length === 0 ? (
        <p className={styles.none}>{group.none}</p>
      ) : (
        <ul className={styles.list}>
          {shown.map((row) => {
            const li = (
              <li>
                <Block row={row} href={props.hrefFor(row)} props={props} />
              </li>
            );
            return <Fragment key={row.id}>{props.wrapRow ? props.wrapRow(li, row) : li}</Fragment>;
          })}
        </ul>
      )}
      <GroupPages label={`${group.title} pages`} page={page} total={group.rows.length} />
    </section>
  );
}

export function AppQueueBlocks<R extends QueueRow>(props: QueueListProps<R>) {
  const styles = useStyles();
  const none = props.groups.every((g) => g.rows.length === 0);
  return (
    <div className={styles.stack}>
      <NewItemsNote newItems={props.newItems} />
      {none ? (
        <p className={styles.none}>{props.emptyText ?? ALL_EMPTY}</p>
      ) : (
        props.groups.map((g) => <BlockGroup key={g.key} group={g} props={props} />)
      )}
      <TruncatedNote truncated={props.truncated} />
    </div>
  );
}
