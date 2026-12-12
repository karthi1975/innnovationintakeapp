/**
 * AppTwoPane: two regions side by side ("Your idea" 2fr, "Your answers" 3fr) that each scroll on their own,
 * under `media.twoPane` (wide and tall enough). The end pane is a fixed header over a scrolling body over a
 * fixed footer, so the primary action and the reason it is unavailable are always in view. Narrower or
 * shorter (200% and 400% zoom), it is one column: start first, nothing scrolls inside anything, nothing
 * sticks. In two-pane mode the end body is a focusable, named group so arrow and Page keys scroll it; the start body is
 * the same while its content is taller than the pane (and no tab stop otherwise).
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useId, useRef, type ReactNode } from 'react';
import { useOverflows } from '../../hooks/useOverflows.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { brand } from '../../theme/colors.ts';
import { density, media, mediaQuery, textStyle } from '../../theme/density.ts';

export interface AppTwoPaneProps {
  /** Heading (h2) and name of the first region. */
  startHeading: string;
  startBody: ReactNode;
  /** Heading (h2) and name of the second region, and of its scrolling group. */
  endHeading: string;
  /** Fixed above the scrolling end body. */
  endHeader?: ReactNode;
  endBody: ReactNode;
  /** Fixed below the scrolling end body. */
  endFooter?: ReactNode;
}

const useStyles = makeStyles({
  root: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    rowGap: density.gap.section,
    columnGap: density.gap.section,
    [media.twoPane]: {
      gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)',
      // One row exactly as tall as the grid (not as tall as its content): without this the implicit row is `auto`,
      // grows with the longer pane, and the answers list never has to scroll inside its pane.
      gridTemplateRows: 'minmax(0, 1fr)',
      flex: '1 1 auto',
      minHeight: 0,
    },
  },
  pane: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    rowGap: density.gap.field,
    [media.twoPane]: { minHeight: 0 },
  },
  heading: { ...textStyle.heading },
  fixed: { flexShrink: 0 },
  body: {
    minWidth: 0,
    [media.twoPane]: {
      flex: '1 1 auto',
      minHeight: 0,
      overflowY: 'auto',
      overscrollBehaviorY: 'contain',
      // Room for a sticky line at the top of the list (a control and its padding, or two lines of text).
      scrollPaddingTop: `calc(${density.size.control} * 2 + ${density.gap.section})`,
    },
  },
  focusable: {
    ':focus-visible': { outlineStyle: 'solid', outlineWidth: density.size.ring, outlineColor: brand.slateGray, outlineOffset: `calc(-1 * ${density.size.ring})`, borderRadius: tokens.borderRadiusMedium },
  },
});

export function AppTwoPane({ startHeading, startBody, endHeading, endHeader, endBody, endFooter }: AppTwoPaneProps) {
  const s = useStyles();
  const twoPane = useMediaQuery(mediaQuery.twoPane);
  const startId = useId();
  const endId = useId();
  const startBodyRef = useRef<HTMLDivElement>(null);
  const startInnerRef = useRef<HTMLDivElement>(null);
  // The idea pane is a tab stop only while its content is taller than the pane, so a keyboard user can scroll it.
  const startScrolls = useOverflows(startBodyRef, [startInnerRef], twoPane);
  return (
    <div className={s.root}>
      <section className={s.pane} aria-labelledby={startId}>
        <h2 id={startId} className={mergeClasses(s.heading, s.fixed)}>
          {startHeading}
        </h2>
        <div
          ref={startBodyRef}
          className={mergeClasses(s.body, twoPane && startScrolls && s.focusable)}
          data-pane-body=""
          {...(twoPane && startScrolls ? { tabIndex: 0, role: 'group', 'aria-labelledby': startId } : {})}
        >
          <div ref={startInnerRef}>{startBody}</div>
        </div>
      </section>
      <section className={s.pane} aria-labelledby={endId}>
        <h2 id={endId} className={mergeClasses(s.heading, s.fixed)}>
          {endHeading}
        </h2>
        {endHeader ? <div className={s.fixed}>{endHeader}</div> : null}
        <div
          className={mergeClasses(s.body, twoPane && s.focusable)}
          data-pane-body=""
          {...(twoPane ? { tabIndex: 0, role: 'group', 'aria-labelledby': endId } : {})}
        >
          {endBody}
        </div>
        {endFooter ? <div className={s.fixed}>{endFooter}</div> : null}
      </section>
    </div>
  );
}
