/**
 * AppTwoPane: two regions side by side ("Your idea" 2fr, "Your answers" 3fr) that each scroll on their own,
 * under `media.twoPane` (wide and tall enough). The end pane is a fixed header over a scrolling body over a
 * fixed footer, so the primary action and the reason it is unavailable are always in view. Narrower or
 * shorter (200% and 400% zoom), it is one column: start first, nothing scrolls inside anything, nothing
 * sticks. In two-pane mode the end body is a focusable, named group so arrow and Page keys scroll it; the start body is
 * the same while its content is taller than the pane (and no tab stop otherwise).
 */
import { makeStyles, mergeClasses, tokens, type GriffelStyle } from '@fluentui/react-components';
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { useOverflows } from '../../hooks/useOverflows.ts';
import { useShowsMessages } from '../../hooks/useShowsMessages.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { brand } from '../../theme/colors.ts';
import { density, media, mediaQuery, textStyle, visuallyHidden } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';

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
  /**
   * Opt in to the taller breakpoint (1024 x 660, `media.desk`) in CSS and in tab stops alike. The request form keeps 600.
   * Static for the life of the component: both halves of the layout must agree.
   */
  tall?: boolean;
  /**
   * Opt in: when something above the box in use gets taller or shorter, the pane scrolls by the same amount so the box stays still.
   * Static for the life of the component (it adds one wrapper element around the pane's content).
   */
  keepPlace?: boolean;
  /** Opt in: in two panes the end footer is at most 30% of the window tall and scrolls inside itself beyond that, by itself when a message appears in it. */
  capEndFooter?: boolean;
  /**
   * Opt in: the end pane is one white sheet with a thin edge on the page's own tint, and the first pane has no box at all (the two sides no
   * longer look alike); its footer is set off from the body by one thin line. No box is drawn inside either. Static for the life of the component.
   */
  sheet?: boolean;
  /**
   * Opt in: how wide the first pane is, in fifths of the width: 2 (the default) or 3 (the first pane is 3/5, the second 2/5). Without it the
   * layout is exactly as before. It changes only the grid, never the tree.
   */
  split?: 2 | 3;
  /** Fixed below the scrolling first body (a foot under the left pane). Absent: nothing is drawn, and the output is as before. */
  startFooter?: ReactNode;
  /** Opt in: the first pane's heading is not seen (the page already says what the list is) and stays the region's name. */
  startHeadingUnseen?: boolean;
  /** Opt in: a small thing at the right end of the request pane's heading (a quiet toggle). */
  startAside?: ReactNode;
  /** Opt in: the end pane's heading is not seen (a page title already says it) and stays the region's name. */
  endHeadingUnseen?: boolean;
}

/** The rules of the two-pane layout under one media key: `media.twoPane` (600 tall) or `media.desk` (660 tall). */
const rootAt = (key: string, columns = 'minmax(0, 2fr) minmax(0, 3fr)'): GriffelStyle => ({
  [key]: {
    gridTemplateColumns: columns,
    // One row exactly as tall as the grid (not as tall as its content): without this the implicit row is `auto`,
    // grows with the longer pane, and the answers list never has to scroll inside its pane.
    gridTemplateRows: 'minmax(0, 1fr)',
    flex: '1 1 auto',
    minHeight: 0,
  },
});
const paneAt = (key: string): GriffelStyle => ({ [key]: { minHeight: 0 } });
const bodyAt = (key: string): GriffelStyle => ({
  [key]: {
    flex: '1 1 auto',
    minHeight: 0,
    overflowY: 'auto',
    overscrollBehaviorY: 'contain',
    // Room for a sticky line at the top of the list (a control and its padding, or two lines of text).
    scrollPaddingTop: `calc(${density.size.control} * 2 + ${density.gap.section})`,
  },
});
const footerCapAt = (key: string): GriffelStyle => ({ [key]: { maxHeight: density.deskFooterMax, overflowY: 'auto' } });

const useStyles = makeStyles({
  root: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    rowGap: density.gap.section,
    columnGap: density.gap.section,
  },
  rootTwo: rootAt(media.twoPane),
  rootDesk: rootAt(media.desk),
  rootDeskThree: rootAt(media.desk, 'minmax(0, 3fr) minmax(0, 2fr)'),
  pane: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    rowGap: density.gap.field,
  },
  paneTwo: paneAt(media.twoPane),
  paneDesk: paneAt(media.desk),
  heading: { ...textStyle.heading },
  unseen: { ...visuallyHidden },
  headRow: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', columnGap: density.gap.inline },
  // The end pane as one sheet: white, a thin quiet edge, its body and footer padded inside it (so the scroll bar is at the sheet's edge).
  sheet: { ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), backgroundColor: brand.white, rowGap: '0', overflow: 'hidden' },
  // A heading that is seen sits in from the sheet's edge like the body below it (a hidden one has no room to take).
  sheetHead: { ...pad(density.pad.cardV, density.pad.cardH), paddingBottom: '0' },
  sheetBody: { ...pad(density.pad.cardV, density.pad.cardH) },
  sheetFoot: { ...pad(density.pad.cardV, density.pad.cardH), borderTopWidth: tokens.strokeWidthThin, borderTopStyle: 'solid', borderTopColor: brand.saltFlat },
  fixed: { flexShrink: 0 },
  body: { minWidth: 0 },
  bodyTwo: bodyAt(media.twoPane),
  bodyDesk: bodyAt(media.desk),
  // One mechanism, in every browser: the browser's own scroll anchoring is off where this hook keeps the place (Safari has none).
  keepsPlace: { overflowAnchor: 'none' },
  footerCapDesk: footerCapAt(media.desk),
  focusable: {
    ':focus-visible': {
      outlineStyle: 'solid',
      outlineWidth: density.size.ring,
      outlineColor: brand.slateGray,
      outlineOffset: `calc(-1 * ${density.size.ring})`,
      borderRadius: tokens.borderRadiusMedium,
    },
  },
});

/**
 * Keeps the place of the box in use. A box that has focus is noted by where it sits in the pane's scrollable area (which scrolling does not
 * change) when it gets focus and after every fix. (Not on scroll: a scroll event is delivered just before the size change it would hide.) When the content changes size and the box has moved
 * within it, the pane scrolls by the same amount, so the box does not move on screen. A hand scroll cannot confuse it, because it never
 * changes that distance. It runs after layout and before paint, so nothing is seen to jump. The browser's own scroll anchoring is
 * switched off on these panes (`keepsPlace`), so this is the only mechanism and it is the same in every browser.
 */
function useKeepsPlace(body: RefObject<HTMLElement | null>, inner: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const pane = body.current;
    const content = inner.current;
    if (!active || !pane || !content || typeof ResizeObserver === 'undefined') return undefined;
    let seen: { el: Element; offset: number } | null = null;
    const holder = (): Element | null => {
      const el = document.activeElement;
      return el !== null && el !== pane && pane.contains(el) ? el : null;
    };
    // Where the box is in the pane's scrollable area. Scrolling does not change it; the content above growing does (margins included).
    const offsetOf = (el: Element): number => el.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop;
    const look = (): void => {
      const el = holder();
      seen = el ? { el, offset: offsetOf(el) } : null;
    };
    const fix = (): void => {
      const el = holder();
      if (seen && el === seen.el) {
        const moved = offsetOf(el) - seen.offset;
        if (moved !== 0) pane.scrollTop += moved;
      }
      look();
    };
    look();
    const observer = new ResizeObserver(fix);
    observer.observe(content);
    pane.addEventListener('focusin', look);
    return () => {
      observer.disconnect();
      pane.removeEventListener('focusin', look);
    };
  }, [body, inner, active]);
}

export function AppTwoPane({
  startHeading,
  startBody,
  endHeading,
  endHeader,
  endBody,
  endFooter,
  tall = false,
  keepPlace = false,
  capEndFooter = false,
  sheet = false,
  endHeadingUnseen = false,
  startHeadingUnseen = false,
  split = 2,
  startFooter,
  startAside,
}: AppTwoPaneProps) {
  const s = useStyles();
  const twoPane = useMediaQuery(tall ? mediaQuery.desk : mediaQuery.twoPane);
  const startId = useId();
  const endId = useId();
  const startBodyRef = useRef<HTMLDivElement>(null);
  const startInnerRef = useRef<HTMLDivElement>(null);
  const endBodyRef = useRef<HTMLDivElement>(null);
  const endInnerRef = useRef<HTMLDivElement>(null);
  const endFooterRef = useRef<HTMLDivElement>(null);
  // The idea pane is a tab stop only while its content is taller than the pane, so a keyboard user can scroll it.
  const startScrolls = useOverflows(startBodyRef, [startInnerRef], twoPane);
  useKeepsPlace(startBodyRef, startInnerRef, keepPlace && twoPane);
  useKeepsPlace(endBodyRef, endInnerRef, keepPlace && twoPane);
  useShowsMessages(endFooterRef, capEndFooter && twoPane && endFooter != null);
  const [rootAtKey, paneAtKey, bodyAtKey] = tall ? [split === 3 ? s.rootDeskThree : s.rootDesk, s.paneDesk, s.bodyDesk] : [s.rootTwo, s.paneTwo, s.bodyTwo];
  return (
    <div className={mergeClasses(s.root, rootAtKey)}>
      <section className={mergeClasses(s.pane, paneAtKey)} aria-labelledby={startId}>
        {startAside ? (
          <div className={mergeClasses(s.fixed, s.headRow)}>
            <h2 id={startId} className={mergeClasses(s.heading, startHeadingUnseen && s.unseen)}>
              {startHeading}
            </h2>
            {startAside}
          </div>
        ) : (
          <h2 id={startId} className={mergeClasses(s.heading, s.fixed, startHeadingUnseen && s.unseen)}>
            {startHeading}
          </h2>
        )}
        <div
          ref={startBodyRef}
          className={mergeClasses(s.body, bodyAtKey, keepPlace && s.keepsPlace, twoPane && startScrolls && s.focusable)}
          data-pane-body=""
          {...(twoPane && startScrolls ? { tabIndex: 0, role: 'group', 'aria-labelledby': startId } : {})}
        >
          <div ref={startInnerRef}>{startBody}</div>
        </div>
        {startFooter ? (
          <div className={s.fixed} data-pane-start-footer="">
            {startFooter}
          </div>
        ) : null}
      </section>
      <section className={mergeClasses(s.pane, paneAtKey, sheet && s.sheet)} aria-labelledby={endId}>
        <h2 id={endId} className={mergeClasses(s.heading, s.fixed, endHeadingUnseen && s.unseen, sheet && !endHeadingUnseen && s.sheetHead)}>
          {endHeading}
        </h2>
        {endHeader ? <div className={s.fixed}>{endHeader}</div> : null}
        <div
          ref={endBodyRef}
          className={mergeClasses(s.body, bodyAtKey, keepPlace && s.keepsPlace, twoPane && s.focusable, sheet && s.sheetBody)}
          data-pane-body=""
          {...(twoPane ? { tabIndex: 0, role: 'group', 'aria-labelledby': endId } : {})}
        >
          {keepPlace ? <div ref={endInnerRef}>{endBody}</div> : endBody}
        </div>
        {endFooter ? (
          <div ref={endFooterRef} className={mergeClasses(s.fixed, capEndFooter && tall && s.footerCapDesk, sheet && s.sheetFoot)} data-pane-footer="">
            {endFooter}
          </div>
        ) : null}
      </section>
    </div>
  );
}
