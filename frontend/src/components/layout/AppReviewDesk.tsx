/**
 * AppReviewDesk: the frame of the domain review page (ARCH-evidence-desk ADR-E5, task T11). It owns the heights, the two panes and the one
 * column. It owns no data and no state.
 *
 *   From 1024 x 660: the request (2/5) and the work (3/5) each scroll on their own, and the sign-off area is fixed under the work pane,
 *   at most 40% of the window tall, scrolling inside itself beyond that. The page is as tall as the window under the header.
 *   Smaller, or zoomed: one column in this order: request, work, sign-off. Nothing scrolls inside anything and nothing is fixed.
 *
 * It is built on `AppTwoPane`, which draws the same React tree in both layouts (only CSS and tab stops change), so a box that someone
 * is typing in is never rebuilt when the window is resized. The caller keeps `workBody` and `signOff` always at the same place in its own
 * tree: no `if` on screen size, evidence or loading may wrap them. When something above the box in use grows, the work pane scrolls by
 * the same amount, so the box stays still.
 */
import { makeStyles } from '@fluentui/react-components';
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
}

const useStyles = makeStyles({
  // In two panes the desk is exactly as tall as the window under the header, so the panes have a height to scroll inside.
  frame: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, [media.desk]: { height: density.fill } },
});

export function AppReviewDesk({ requestHeading, requestBody, workHeading, workBody, signOff }: AppReviewDeskProps) {
  const styles = useStyles();
  return (
    <div className={styles.frame}>
      <AppTwoPane tall keepPlace capEndFooter startHeading={requestHeading} startBody={requestBody} endHeading={workHeading} endBody={workBody} endFooter={signOff} />
    </div>
  );
}
