/**
 * AppQueueBoard: the work list from 1024 x 660, beside a preview pane. One table with the two groups ("Needs you", "Waiting on others").
 * A row is one link holding the number and the title, with the reason (or who it waits for, and how long) under it and the bars at the end.
 * Up and Down move between the links, across both groups; Enter opens (the link does that). The link that has focus is the one the preview
 * shows, so the caller reads the preview for `onSelect` and draws it in the other pane.
 *
 * Motion (moments 1 and 2 of docs/design/MOTION-and-titles.md) is the caller's: `wrapTitle` and `wrapRow` wrap the title element and the
 * row. Here nothing starts a movement. New items by somebody else wait behind `newItems` ("2 new. Show them."), so no row moves under a reader.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { WorkItem } from '@intake/shared/api/workspace';
import { Fragment, useRef, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { action, border, text } from '../../theme/semantic.ts';
import { AppDomainBars } from '../progress/index.ts';
import { ALL_EMPTY, GROUPS, GroupPages, GroupTitle, NewItemsNote, RequestWords, TruncatedNote, usePage, type QueueListProps } from './AppQueueBlocks.tsx';
import { countsOf, groupsOf, waitWords } from './waitWords.ts';

export interface AppQueueBoardProps extends QueueListProps {
  /** The request the preview shows. */
  selectedId?: string | undefined;
  /** A link was focused, or its row was pressed. The caller reads the preview. */
  onSelect?: ((item: WorkItem) => void) | undefined;
}

const useStyles = makeStyles({
  table: { width: '100%', borderCollapse: 'collapse' },
  hidden: visuallyHidden,
  groupCell: { paddingTop: density.gap.page, paddingBottom: density.gap.tight, paddingInline: density.pad.rowH, textAlign: 'left', fontWeight: tokens.fontWeightRegular },
  heading: { ...textStyle.heading, margin: 0, color: text.primary },
  none: { ...textStyle.body, color: text.muted, margin: 0, paddingTop: density.gap.tight },
  row: {
    cursor: 'pointer',
    borderBottom: `${tokens.strokeWidthThin} solid ${border.quiet}`,
    ':hover': { backgroundColor: tokens.colorNeutralBackground1Hover },
  },
  selected: { backgroundColor: tokens.colorNeutralBackground1Selected, boxShadow: `inset ${tokens.strokeWidthThickest} 0 0 ${brand.red}` },
  what: { textAlign: 'left', fontWeight: tokens.fontWeightRegular, paddingBlock: density.pad.rowV, paddingInline: density.pad.rowH },
  link: {
    display: 'block',
    color: action.quiet,
    textDecorationLine: 'none',
    ':hover': { textDecorationLine: 'underline' },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
  why: { ...textStyle.small, color: text.muted, display: 'block' },
  // The bars are one picture that scales down inside its cell, so the cell needs a width of its own (`term` is 160 px: 10 parts at full size).
  bars: { paddingInline: density.pad.rowH, whiteSpace: 'nowrap', minWidth: density.width.term, textAlign: 'right' },
  pages: { paddingBlock: density.gap.inline, paddingInline: density.pad.rowH },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  empty: { ...textStyle.body, color: text.muted, margin: 0 },
});

function Row({ item, selected, props }: { item: WorkItem; selected: boolean; props: AppQueueBoardProps }) {
  const styles = useStyles();
  const select = (): void => props.onSelect?.(item);
  const row = (
    <tr
      className={mergeClasses(styles.row, selected && styles.selected)}
      data-selected={selected || undefined}
      onClick={(e) => {
        if (!(e.target instanceof Element) || !e.target.closest('a,button')) select();
      }}
    >
      <th scope="row" className={styles.what}>
        <Link to={props.hrefFor(item)} className={styles.link} data-queue-link="" aria-current={selected ? 'true' : undefined} onFocus={select}>
          <RequestWords item={item} wrapTitle={props.wrapTitle} />
        </Link>
        <span className={styles.why}>{waitWords(item, props.now)}</span>
      </th>
      <td className={styles.bars}>{item.domains?.length ? <AppDomainBars counts={countsOf(item.domains)} /> : null}</td>
    </tr>
  );
  return <Fragment>{props.wrapRow ? props.wrapRow(row, item) : row}</Fragment>;
}

export function AppQueueBoard(props: AppQueueBoardProps) {
  const styles = useStyles();
  const table = useRef<HTMLTableElement>(null);
  const groups = groupsOf(props.items);
  const pages = [usePage(groups.needsYou.length), usePage(groups.waiting.length)] as const;
  const lists = [groups.needsYou, groups.waiting] as const;

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const links = Array.from(table.current?.querySelectorAll<HTMLElement>('a[data-queue-link]') ?? []);
    const at = links.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    links[Math.min(links.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  if (props.items.length === 0) {
    return (
      <div className={styles.stack}>
        <NewItemsNote newItems={props.newItems} />
        <p className={styles.empty}>{ALL_EMPTY}</p>
      </div>
    );
  }
  return (
    <div className={styles.stack}>
      <NewItemsNote newItems={props.newItems} />
      <table ref={table} className={styles.table} onKeyDown={onKeyDown}>
        <caption className={styles.hidden}>Requests. Up and Down move between them, Enter opens one.</caption>
        <thead className={styles.hidden}>
          <tr>
            <th scope="col">Request</th>
            <th scope="col">Progress</th>
          </tr>
        </thead>
        {GROUPS.map((group, g) => {
          const items = lists[g] as WorkItem[];
          const page = pages[g] as ReturnType<typeof usePage>;
          return (
            <tbody key={group.key}>
              <tr>
                <th colSpan={2} scope="colgroup" className={styles.groupCell}>
                  <h2 className={styles.heading}>
                    <GroupTitle title={group.title} count={items.length} />
                  </h2>
                  {items.length === 0 ? <p className={styles.none}>{group.none}</p> : null}
                </th>
              </tr>
              {items.slice(page.start, page.end).map((item) => (
                <Row key={item.id} item={item} selected={item.id === props.selectedId} props={props} />
              ))}
              {page.paged ? (
                <tr>
                  <td colSpan={2} className={styles.pages}>
                    <GroupPages label={`${group.title} pages`} page={page} total={items.length} />
                  </td>
                </tr>
              ) : null}
            </tbody>
          );
        })}
      </table>
      <TruncatedNote truncated={props.truncated} />
    </div>
  );
}
