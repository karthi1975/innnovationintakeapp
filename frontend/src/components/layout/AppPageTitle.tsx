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
 * The line that stays: when the heading scrolls out of view, one thin line under the header keeps the number and the title, so a
 * person always sees which request a step is about. It hangs from the header itself (it is drawn into the shell's `data-stay-slot`, a
 * zero-height box at the header's lower edge), so it is flush with the header at every scroll position, with or without the bar above
 * it, at any header height and zoom, with nothing measured to place it. Only "is the heading behind the header" needs the header's height. It fades in within 120 ms (at once with reduced motion), is hidden from screen readers
 * (the heading is still there), holds nothing that takes focus, and the page's scroll padding is raised so a focused field is never put
 * under it. Where the heading never leaves the view (the two-pane desk) it never shows.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { density, media, mediaQuery, textStyle, visuallyHidden } from '../../theme/density.ts';
import { transition } from '../../theme/motion.ts';
import { border as edge, surface, text as ink } from '../../theme/semantic.ts';
import { AppLink } from '../common/AppLink.tsx';
import { AppTravelTitle } from '../motion/travel.tsx';
import { useTitleFocus } from './useTitleFocus.ts';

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
  /** Move focus to the heading when the page opens (a page reached by a press), without scrolling. It is never a tab stop. See `useTitleFocus`. */
  focus?: boolean | undefined;
  /** Wraps the title text for the travelling title. It must return its argument inside whatever it adds. */
  wrapTitle?: ((title: ReactNode) => ReactNode) | undefined;
  /** Default true. `false` leaves out the line that stays. */
  stay?: boolean | undefined;
  /** Opt in: the number is not seen in the heading (the page says it in its own line) but stays in the heading's name for a screen reader. */
  numberUnseen?: boolean | undefined;
  /** Opt in: below the wide layout the badge stands at the right end of the back link's line, not alone on a line of its own. */
  badgeUp?: boolean | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  // The badge up: back link and badge share the first line; wide, the badge is on the heading's line at the right end.
  rootUp: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: density.gap.inline, alignItems: 'center' },
  upBack: { gridColumn: '1', gridRow: '1', justifySelf: 'start' },
  upRow: { gridColumn: '1 / -1', gridRow: '2', [media.wide]: { gridColumn: '1' } },
  upBadge: { gridColumn: '2', gridRow: '1', [media.wide]: { gridRow: '2' } },
  upLine: { gridColumn: '1 / -1', gridRow: '3' },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight, minWidth: 0 },
  title: { ...textStyle.pageTitle, overflowWrap: 'anywhere', minWidth: 0 },
  focusable: { outlineStyle: 'none' },
  unseen: { ...visuallyHidden },
  number: { color: ink.muted, fontWeight: tokens.fontWeightRegular },
  line: { ...textStyle.body, margin: 0, color: ink.muted },
  stay: {
    left: 0,
    right: 0,
    boxSizing: 'border-box',
    backgroundColor: surface.card,
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomStyle: 'solid',
    borderBottomColor: edge.quiet,
    opacity: 0,
    pointerEvents: 'none',
    ...transition('titleBar', ['opacity']),
  },
  // In the header's slot the line is placed by the slot; with no header (a test, a bare page) it sits at the top of the window.
  stayLoose: { position: 'fixed', top: 0, zIndex: 90 },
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

/** How tall the sticky product header is, in CSS pixels (0 when the page has none). Its height, not its lower edge: that is further down while a bar above it has not yet scrolled away. */
const headerHeight = (): number => {
  // On a phone the header scrolls away with the page: nothing covers the top of the window.
  if (typeof window.matchMedia === 'function' && window.matchMedia(mediaQuery.narrow).matches) return 0;
  return document.querySelector('header')?.getBoundingClientRect().height ?? 0;
};
const noSubscription = (): (() => void) => () => undefined;
const slotOf = (): Element | null => document.querySelector('[data-stay-slot]');

export function AppPageTitle({ title, number, line, badge, back, travelId, focus = false, wrapTitle, stay = true, numberUnseen = false, badgeUp = false }: AppPageTitleProps) {
  const styles = useStyles();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const backRef = useTitleFocus({ page: travelId && back ? `${travelId} ${back.to}` : undefined, focus, heading: headingRef });
  const stayRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const [top, setTop] = useState(0);
  // Read after the page is drawn: the shell's slot is there by then even on the first draw of the app.
  const slot = useSyncExternalStore(
    noSubscription,
    () => (stay ? slotOf() : null),
    () => null,
  );
  const [lineHeight, setLineHeight] = useState(0);

  // The header's height follows the header: a wrapped navigation, a resize or a zoom changes it. The line's own height is followed too.
  useEffect(() => {
    if (!stay) return undefined;
    const measure = (): void => {
      setTop(Math.max(0, Math.round(headerHeight())));
      setLineHeight(Math.round(stayRef.current?.offsetHeight ?? 0));
    };
    measure();
    const header = document.querySelector('header');
    if (header === null || typeof ResizeObserver !== 'function') return undefined;
    const watcher = new ResizeObserver(measure);
    watcher.observe(header);
    const query = typeof window.matchMedia === 'function' ? window.matchMedia(mediaQuery.narrow) : null;
    query?.addEventListener('change', measure);
    if (stayRef.current) watcher.observe(stayRef.current);
    return () => {
      watcher.disconnect();
      query?.removeEventListener('change', measure);
    };
  }, [stay, slot]);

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
    root.style.scrollPaddingTop = `${top + (stayRef.current?.offsetHeight ?? lineHeight)}px`;
    return () => {
      root.style.scrollPaddingTop = before;
    };
  }, [stay, top, shown, lineHeight]);

  const words = <span>{title}</span>;
  const traveling = travelId ? (
    <AppTravelTitle id={travelId} heading>
      {words}
    </AppTravelTitle>
  ) : (
    words
  );
  const stayLine = stay ? (
    <div
      ref={stayRef}
      aria-hidden="true"
      data-stay={shown ? 'shown' : 'hidden'}
      className={mergeClasses(styles.stay, slot === null && styles.stayLoose, shown && styles.stayShown)}
    >
      <div className={styles.stayInner}>
        {number ? <span className={styles.stayNumber}>{number}</span> : null}
        {number ? ' ' : null}
        <span className={styles.stayTitle} data-stay-title="">
          {title}
        </span>
      </div>
    </div>
  ) : null;
  return (
    <div className={mergeClasses(styles.root, badgeUp && styles.rootUp)}>
      {back ? <AppLink ref={backRef} to={back.to} onClick={back.onClick} className={badgeUp ? styles.upBack : undefined}>{`\u2039 ${back.label}`}</AppLink> : null}
      <div className={mergeClasses(styles.row, badgeUp && styles.upRow)}>
        <h1 ref={headingRef} className={mergeClasses(styles.title, focus && styles.focusable)} {...(focus ? { tabIndex: -1 } : {})}>
          {number ? <span className={numberUnseen ? styles.unseen : styles.number}>{number}</span> : null}
          {number ? ' ' : null}
          {wrapTitle ? wrapTitle(traveling) : traveling}
        </h1>
        {badgeUp ? null : badge}
      </div>
      {badgeUp && badge ? (
        <div className={styles.upBadge} data-badge-up="">
          {badge}
        </div>
      ) : null}
      {line ? <p className={mergeClasses(styles.line, badgeUp && styles.upLine)}>{line}</p> : null}
      {slot === null ? stayLine : stayLine ? createPortal(stayLine, slot) : null}
    </div>
  );
}
