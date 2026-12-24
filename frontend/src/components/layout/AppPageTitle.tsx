/**
 * AppPageTitle: the title of a page (docs/design/MOTION-and-titles.md, "Titles"). One `h1` that names the thing, the request's number
 * before it when it is a request, one line under it for what is due, a slot for a badge, and a way back.
 *
 *   <AppPageTitle number="ITR-2026-0004" title={request.title} line="Waiting for Security" badge={<AppBadge .../>}
 *                 back={{ to: '/', label: 'Work queue' }} wrapTitle={(t) => <TravellingTitle id={request.id}>{t}</TravellingTitle>} />
 *
 * `wrapTitle` receives the title text and returns it wrapped, inside the heading, for the title that travels from the list (M1). This part
 * starts no movement of its own and writes no transition name.
 *
 * The line that stays: when the heading scrolls out of view, one thin line fixed under the header keeps the number and the title, so a
 * person always sees which request a step is about. It fades in within 120 ms (at once with reduced motion), is hidden from screen readers
 * (the heading is still there), holds nothing that takes focus, and the page's scroll padding is raised so a focused field is never put
 * under it. Where the heading never leaves the view (the two-pane desk) it never shows.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { transition } from '../../theme/motion.ts';
import { border as edge, surface, text as ink } from '../../theme/semantic.ts';
import { AppLink } from '../common/AppLink.tsx';
import { AppTravelTitle } from '../motion/travel.tsx';

export interface AppPageTitleProps {
  /** The heading: at most 5 words for a page, a request's own title for a request. */
  title: string;
  /** The request's number, shown before the title in the heading and in the line that stays. */
  number?: string | undefined;
  /** The one line under the heading: what is due. */
  line?: ReactNode;
  /** A badge beside the heading (the stage). */
  badge?: ReactNode;
  /** The way back. */
  /** `onClick` lets the page act on a press first (the title travelling back to its row); it may `preventDefault` and navigate itself. */
  back?: { to: string; label: string; onClick?: ((e: MouseEvent<HTMLAnchorElement>) => void) | undefined } | undefined;
  /**
   * The request's id: the title text is then the title that travels between the list and this page (`AppTravelTitle`, always named here).
   * Only the words travel; the number stays where it is. Needs `<MotionStyles />` high in the app.
   */
  travelId?: string | undefined;
  /** Move focus to the heading when the page opens (a page reached by a press), without scrolling. It is never a tab stop. */
  focus?: boolean | undefined;
  /** Wraps the title text for the travelling title. It must return its argument inside whatever it adds. */
  wrapTitle?: ((title: ReactNode) => ReactNode) | undefined;
  /** Default true. `false` leaves out the line that stays. */
  stay?: boolean | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight, minWidth: 0 },
  title: { ...textStyle.pageTitle, overflowWrap: 'anywhere', minWidth: 0 },
  focusable: { outlineStyle: 'none' },
  number: { color: ink.muted, fontWeight: tokens.fontWeightRegular },
  line: { ...textStyle.body, margin: 0, color: ink.muted },
  stay: {
    position: 'fixed',
    left: 0,
    right: 0,
    zIndex: 90,
    boxSizing: 'border-box',
    backgroundColor: surface.card,
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomStyle: 'solid',
    borderBottomColor: edge.quiet,
    opacity: 0,
    pointerEvents: 'none',
    ...transition('titleBar', ['opacity']),
  },
  stayShown: { opacity: 1 },
  stayInner: {
    ...textStyle.small,
    display: 'flex',
    alignItems: 'baseline',
    columnGap: density.gap.inline,
    maxWidth: density.width.page,
    marginLeft: 'auto',
    marginRight: 'auto',
    paddingTop: density.gap.tight,
    paddingBottom: density.gap.tight,
    paddingLeft: density.pad.cardH,
    paddingRight: density.pad.cardH,
    boxSizing: 'border-box',
    color: ink.primary,
    fontWeight: tokens.fontWeightSemibold,
  },
  stayNumber: { flexShrink: 0, color: ink.muted, fontWeight: tokens.fontWeightRegular },
  stayTitle: { minWidth: 0, overflowX: 'hidden', overflowY: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
});

/** Where the sticky product header ends, in CSS pixels (0 when the page has none). */
const headerBottom = (): number => document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;

export function AppPageTitle({ title, number, line, badge, back, travelId, focus = false, wrapTitle, stay = true }: AppPageTitleProps) {
  const styles = useStyles();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stayRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const [top, setTop] = useState(0);

  // Where the header ends follows the header: a wrapped navigation, a resize or a zoom changes it.
  useEffect(() => {
    if (!stay) return undefined;
    const measure = (): void => setTop(Math.max(0, Math.round(headerBottom())));
    measure();
    const header = document.querySelector('header');
    if (header === null || typeof ResizeObserver !== 'function') return undefined;
    const watcher = new ResizeObserver(measure);
    watcher.observe(header);
    return () => watcher.disconnect();
  }, [stay]);

  useEffect(() => {
    const heading = headingRef.current;
    if (!stay || heading === null || typeof IntersectionObserver !== 'function') return undefined;
    // The header covers the top of the window, so a heading behind it counts as out of view. Out of view above the window only:
    // a heading still below the fold is not "left".
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setShown(!last.isIntersecting && last.boundingClientRect.top < top);
      },
      { rootMargin: `-${top}px 0px 0px 0px` },
    );
    observer.observe(heading);
    return () => observer.disconnect();
  }, [stay, top]);

  // A field that is focused is scrolled clear of the header and the line, never under them.
  useEffect(() => {
    if (!stay) return undefined;
    const root = document.documentElement;
    const before = root.style.scrollPaddingTop;
    root.style.scrollPaddingTop = `${top + (stayRef.current?.offsetHeight ?? 0)}px`;
    return () => {
      root.style.scrollPaddingTop = before;
    };
  }, [stay, top, shown]);

  useEffect(() => {
    if (focus) headingRef.current?.focus({ preventScroll: true });
  }, [focus]);

  const words = <span>{title}</span>;
  const traveling = travelId ? (
    <AppTravelTitle id={travelId} heading>
      {words}
    </AppTravelTitle>
  ) : (
    words
  );
  return (
    <div className={styles.root}>
      {back ? <AppLink to={back.to} onClick={back.onClick}>{`\u2039 ${back.label}`}</AppLink> : null}
      <div className={styles.row}>
        <h1 ref={headingRef} className={mergeClasses(styles.title, focus && styles.focusable)} {...(focus ? { tabIndex: -1 } : {})}>
          {number ? <span className={styles.number}>{number}</span> : null}
          {number ? ' ' : null}
          {wrapTitle ? wrapTitle(traveling) : traveling}
        </h1>
        {badge}
      </div>
      {line ? <p className={styles.line}>{line}</p> : null}
      {stay ? (
        <div
          ref={stayRef}
          aria-hidden="true"
          data-stay={shown ? 'shown' : 'hidden'}
          className={mergeClasses(styles.stay, shown && styles.stayShown)}
          style={{ top }}
        >
          <div className={styles.stayInner}>
            {number ? <span className={styles.stayNumber}>{number}</span> : null}
            {number ? ' ' : null}
            <span className={styles.stayTitle} data-stay-title="">
              {title}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
