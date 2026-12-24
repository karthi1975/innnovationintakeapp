/**
 * AppReviewDesk: the frame of the domain review page (ARCH-evidence-desk ADR-E5, task T11). It owns the heights, the two panes and the one
 * column. It owns no data and no state.
 *
 *   From 1024 x 660: the request (2/5) and the work (3/5) each scroll on their own, and the sign-off area is fixed under the work pane,
 *   at most 30% of the window tall, scrolling inside itself beyond that. The page is as tall as the window under the header.
 *   Smaller, or zoomed: one column in this order: request, work, sign-off. Nothing scrolls inside anything and nothing is fixed.
 *
 * It is built on `AppTwoPane`, which draws the same React tree in both layouts (only CSS and tab stops change), so a box that someone
 * is typing in is never rebuilt when the window is resized. The caller keeps `workBody` and `signOff` always at the same place in its own
 * tree: no `if` on screen size, evidence or loading may wrap them. When something above the box in use grows, the work pane scrolls by
 * the same amount, so the box stays still.
 */
import { makeStyles, mergeClasses } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { density, media } from '../../theme/density.ts';
import { AppTwoPane } from './AppTwoPane.tsx';

export interface AppReviewDeskProps {
  /** The h2 and name of the request pane ("The request"). */
  requestHeading: string;
  /** The request, read-only. */
  requestBody: ReactNode;
  /** The h2 and name of the work pane ("Security review"). */
  workHeading: string;
  /** Why asked, the questions, the brief, other domains. Scrolls in two panes. */
  workBody: ReactNode;
  /** The sign-off area. Last in the page for keyboard and screen reader; fixed under the work pane in two panes. */
  signOff: ReactNode;
  /**
   * Opt in: the desk takes the room its parent leaves (the parent is a column as tall as the window, with the title above) instead of the
   * window's whole height, so a page with a title over the desk is not taller than the window.
   */
  fill?: boolean;
  /** Opt in: the work pane is one white sheet and the request pane has no box, the sign-off area set off by one thin line. */
  sheet?: boolean;
  /** Opt in: 3 makes the request pane 3/5 and the work pane 2/5 (default 2: 2/5 and 3/5). Grid only; the tree is the same. */
  split?: 2 | 3;
  /** Opt in: a foot fixed under the request pane. Absent: nothing is drawn. */
  startFooter?: ReactNode;
  /** Opt in: the work pane's heading is not seen (the page title says it) and stays the region's name. */
  workHeadingUnseen?: boolean;
  /** Opt in: the request pane's heading is not seen (a list whose page title already says it) and stays the region's name. */
  startHeadingUnseen?: boolean;
  /** Opt in: a small thing at the right end of the request pane's heading. */
  requestAside?: ReactNode;
}

const useStyles = makeStyles({
  // In two panes the desk is exactly as tall as the window under the header, so the panes have a height to scroll inside.
  frame: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, [media.desk]: { height: density.fill } },
  // The parent is a column that is as tall as the window under the header: the desk is what is left of it.
  frameFill: { [media.desk]: { height: 'auto', flex: '1 1 auto', minHeight: 0 } },
});

export function AppReviewDesk({
  requestHeading,
  requestBody,
  workHeading,
  workBody,
  signOff,
  fill = false,
  sheet = false,
  workHeadingUnseen = false,
  startHeadingUnseen = false,
  split,
  startFooter,
  requestAside,
}: AppReviewDeskProps) {
  const styles = useStyles();
  return (
    <div className={mergeClasses(styles.frame, fill && styles.frameFill)}>
      <AppTwoPane
        tall
        keepPlace
        capEndFooter
        sheet={sheet}
        endHeadingUnseen={workHeadingUnseen}
        startHeadingUnseen={startHeadingUnseen}
        {...(split !== undefined ? { split } : {})}
        {...(startFooter !== undefined ? { startFooter } : {})}
        {...(requestAside !== undefined ? { startAside: requestAside } : {})}
        startHeading={requestHeading}
        startBody={requestBody}
        endHeading={workHeading}
        endBody={workBody}
        endFooter={signOff}
      />
    </div>
  );
}
