/**
 * AppQueueBoard: the work list from 1024 x 660, beside a preview pane. One table with the two groups ("Needs you", "Waiting on others").
 * A row is one link holding the number and the title, with the reason (or who it waits for, and how long) under it and the bars at the end.
 * Up and Down move between the links, across both groups; Enter opens (the link does that). The link that has focus is the one the preview
 * shows, so the caller reads the preview for `onSelect` and draws it in the other pane.
 *
 * Motion (moments 1 and 2 of docs/design/MOTION-and-titles.md) is the caller's: `wrapTitle` and `wrapRow` wrap the title element and the
 * row. Here nothing starts a movement. New items by somebody else wait behind `newItems` ("2 new. Show it."), so no row moves under a reader.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { Fragment, useRef, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { action, border, text } from '../../theme/semantic.ts';
import { AppDomainBars } from '../progress/index.ts';
import { ALL_EMPTY, GroupPages, GroupTitle, QueueLine, openOnPlainClick, RequestWords, TruncatedNote, usePage, type QueueGroup, type QueueListProps, type QueueRow } from './AppQueueBlocks.tsx';
import { countsOf } from './waitWords.ts';

export interface AppQueueBoardProps<R extends QueueRow = QueueRow> extends QueueListProps<R> {
  /** The request the preview shows. */
  selectedId?: string | undefined;
  /** A link was focused, or its row was pressed. The caller reads the preview. */
  onSelect?: ((row: R) => void) | undefined;
}

const useStyles = makeStyles({
  table: { width: '100%', borderCollapse: 'collapse' },
  hidden: visuallyHidden,
  // Focus is put here by the page (after "Show it"), not by a key: no ring.
  noRing: { outlineStyle: 'none' },
  groupCell: { paddingTop: density.gap.page, paddingBottom: density.gap.tight, paddingInline: density.pad.rowH, textAlign: 'left', fontWeight: tokens.fontWeightRegular },
  // The first group sits right under the line above the list: the space between groups is for the groups after it.
  firstGroup: { paddingTop: 0 },
  heading: { ...textStyle.heading, margin: 0, color: text.primary },
  none: { ...textStyle.body, color: text.muted, margin: 0, paddingTop: density.gap.tight },
  row: {
    cursor: 'pointer',
    borderBottom: `${tokens.strokeWidthThin} solid ${border.quiet}`,
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
  },
  selected: { backgroundColor: tokens.colorNeutralBackground1Selected, boxShadow: `inset ${tokens.strokeWidthThickest} 0 0 ${brand.red}` },
  what: { textAlign: 'left', fontWeight: tokens.fontWeightRegular, paddingBlock: density.pad.rowV, paddingInline: density.pad.rowH },
  // The ring is drawn inside the link's own box, in padding made for it, so it never touches the line of words under the title.
  link: {
    display: 'block',
    paddingBlock: tokens.spacingVerticalXS,
    paddingInline: tokens.spacingHorizontalXS,
    marginInline: `calc(-1 * ${tokens.spacingHorizontalXS})`,
    color: action.quiet,
    textDecorationLine: 'none',
    ':hover': { textDecorationLine: 'underline' },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: `calc(-1 * ${tokens.strokeWidthThicker})` },
  },
  why: { ...textStyle.small, color: text.muted, display: 'block' },
  // The bars are one picture that scales down inside its cell, so the cell needs a width of its own (`term` is 160 px: 10 parts at full size).
  bars: { paddingInline: density.pad.rowH, whiteSpace: 'nowrap', minWidth: density.width.term, textAlign: 'right' },
  pages: { paddingBlock: density.gap.inline, paddingInline: density.pad.rowH },
  stack: { position: 'relative', display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  // The line above the list belongs to the first group: the normal gap between a line and a heading, not the gap between sections.
  lineGap: { marginBlockEnd: `calc(${density.gap.inline} - ${density.gap.section})` },
  empty: { ...textStyle.body, color: text.muted, margin: 0 },
});

function Row<R extends QueueRow>({ row, selected, props }: { row: R; selected: boolean; props: AppQueueBoardProps<R> }) {
  const styles = useStyles();
  const select = (): void => props.onSelect?.(row);
  const href = props.hrefFor(row);
  const tr = (
    <tr
      className={mergeClasses(styles.row, selected && styles.selected)}
      data-selected={selected || undefined}
      onClick={(e) => {
        if (!(e.target instanceof Element) || !e.target.closest('a,button')) select();
      }}
    >
      <th scope="row" className={styles.what}>
        <Link to={href} className={styles.link} data-queue-link="" data-request-id={row.id} aria-current={selected ? 'true' : undefined} onFocus={select} onClick={openOnPlainClick(props.open, row, href)}>
          <RequestWords row={row} wrapTitle={props.wrapTitle} />
        </Link>
        <span className={styles.why}>{row.words}</span>
      </th>
      <td className={styles.bars}>{row.domains?.length ? <AppDomainBars counts={countsOf(row.domains)} /> : null}</td>
    </tr>
  );
  return <Fragment>{props.wrapRow ? props.wrapRow(tr, row) : tr}</Fragment>;
}

function BoardGroup<R extends QueueRow>({ group, props, first }: { group: QueueGroup<R>; props: AppQueueBoardProps<R>; first: boolean }) {
  const styles = useStyles();
  const page = usePage(group.rows.length);
  return (
    <tbody>
      <tr>
        <th colSpan={2} scope="colgroup" className={mergeClasses(styles.groupCell, first && styles.firstGroup)}>
          <h2 className={mergeClasses(styles.heading, styles.noRing, group.titleUnseen && styles.hidden)} tabIndex={-1} data-list-heading="">
            <GroupTitle title={group.title} count={group.rows.length} />
          </h2>
          {group.rows.length === 0 ? <p className={styles.none}>{group.none}</p> : null}
        </th>
      </tr>
      {group.rows.slice(page.start, page.end).map((row) => (
        <Row key={row.id} row={row} selected={row.id === props.selectedId} props={props} />
      ))}
      {page.paged ? (
        <tr>
          <td colSpan={2} className={styles.pages}>
            <GroupPages label={`${group.title} pages`} page={page} total={group.rows.length} />
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}

export function AppQueueBoard<R extends QueueRow>(props: AppQueueBoardProps<R>) {
  const styles = useStyles();
  const table = useRef<HTMLTableElement>(null);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const links = Array.from(table.current?.querySelectorAll<HTMLElement>('a[data-queue-link]') ?? []);
    const at = links.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    links[Math.min(links.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  if (props.groups.every((g) => g.rows.length === 0)) {
    return (
      <div className={styles.stack}>
        <QueueLine newItems={props.newItems} groups={props.groups} bars={false} />
        <p className={mergeClasses(styles.empty, styles.noRing)} tabIndex={-1} data-list-heading="">{props.emptyText ?? ALL_EMPTY}</p>
      </div>
    );
  }
  return (
    <div className={styles.stack}>
      <QueueLine newItems={props.newItems} groups={props.groups} bars={props.barsNote !== false} gapBelow={styles.lineGap} />
      <table ref={table} className={styles.table} onKeyDown={onKeyDown}>
        <caption className={styles.hidden}>Requests. Up and Down move between them, Enter opens one.</caption>
        <thead className={styles.hidden}>
          <tr>
            <th scope="col">Request</th>
            <th scope="col">Progress</th>
          </tr>
        </thead>
        {props.groups.map((g, at) => (
          <BoardGroup key={g.key} group={g} props={props} first={at === 0} />
        ))}
      </table>
      <TruncatedNote truncated={props.truncated} />
    </div>
  );
}
