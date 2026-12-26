/**
 * ScrollPane: one pane of a workspace that fills the window (`media.workspace`). It scrolls on its own, never passes its scroll on to the page, and
 * shows a soft fade at an edge that has more behind it (macOS hides scroll bars). It is a named stop for the keyboard while it scrolls. On a smaller
 * window it is an ordinary part of the page: nothing scrolls inside it.
 *
 * `place` names what is shown: each place keeps its own scroll position. A new `topOf` (another item in the same place) starts at the top.
 * A heading that stays while its part scrolls carries `data-pane-head`: the fade hangs under it, and a focused control is never brought under it.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, media, mediaQuery } from '../../theme/density.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';

export interface ScrollPaneProps {
  label: string;
  role?: 'region' | 'group';
  place?: string;
  topOf?: string;
  className?: string | undefined;
  paneRef?: Ref<HTMLDivElement> | undefined;
  children: ReactNode;
}

const useStyles = makeStyles({
  frame: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    [media.workspace]: { flexGrow: 1, flexBasis: 0, minHeight: 0 },
  },
  pane: {
    minWidth: 0,
    [media.workspace]: {
      flexGrow: 1,
      minHeight: 0,
      overflowY: 'auto',
      overscrollBehaviorY: 'contain',
      scrollbarGutter: 'stable',
      scrollPaddingTop: `calc(var(--pane-head-most, 0rem) + ${density.gap.inline})`,
      scrollPaddingBottom: density.gap.inline,
    },
    ':focus-visible': {
      outlineStyle: 'solid',
      outlineWidth: density.size.ring,
      outlineColor: brand.slateGray,
      outlineOffset: `calc(-1 * ${density.size.ring})`,
      borderRadius: tokens.borderRadiusMedium,
    },
  },
  fade: {
    display: 'none',
    position: 'absolute',
    left: 0,
    right: 0,
    height: density.paneFade,
    pointerEvents: 'none',
    zIndex: 2,
    opacity: 0.25,
    [media.workspace]: { display: 'block' },
  },
  above: {
    top: 'var(--pane-head-now, 0)',
    backgroundImage: `linear-gradient(to bottom, ${brand.slateGray}, transparent)`,
  },
  below: {
    bottom: 0,
    backgroundImage: `linear-gradient(to top, ${brand.slateGray}, transparent)`,
  },
});

export function ScrollPane({ label, role = 'group', place = '', topOf = '', className, paneRef, children }: ScrollPaneProps) {
  const styles = useStyles();
  const scrolls = !useMediaQuery(mediaQuery.oneColumn);
  const frame = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  useImperativeHandle(paneRef, () => pane.current!, []);
  const inner = useRef<HTMLDivElement>(null);
  const places = useRef(new Map<string, number>());
  const [edges, setEdges] = useState({ above: false, below: false });

  const measure = useCallback((): void => {
    const el = pane.current;
    if (!el || !frame.current) return;
    const above = el.scrollTop > 0;
    const below = el.scrollHeight - el.clientHeight - el.scrollTop > 1;
    setEdges((e) => (e.above === above && e.below === below ? e : { above, below }));
    const top = el.getBoundingClientRect().top;
    const heads = [...el.querySelectorAll<HTMLElement>('[data-pane-head]')].filter((h) => h.offsetHeight > 0);
    // The one that stands at the top. A closed heading only passes by.
    const now = heads.filter((h) => Math.abs(h.getBoundingClientRect().top - top) <= 1).at(-1);
    frame.current.style.setProperty('--pane-head-now', `${now ? now.getBoundingClientRect().bottom - top : 0}px`);
    frame.current.style.setProperty('--pane-head-most', `${Math.max(0, ...heads.map((h) => h.offsetHeight))}px`);
  }, []);

  const last = useRef({ place, topOf });
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { place, topOf };
    if (before.topOf !== topOf) places.current.delete(place);
    if (pane.current && (before.topOf !== topOf || before.place !== place)) pane.current.scrollTop = places.current.get(place) ?? 0;
    measure();
  }, [place, topOf, measure]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !pane.current || !inner.current) return undefined;
    const seen = new ResizeObserver(measure);
    seen.observe(pane.current);
    seen.observe(inner.current);
    return () => seen.disconnect();
  }, [measure]);

  return (
    <div className={mergeClasses(styles.frame, className)} ref={frame}>
      <div
        className={styles.pane}
        role={role}
        aria-label={label}
        tabIndex={scrolls && (edges.above || edges.below) ? 0 : -1}
        ref={pane}
        onScroll={() => {
          if (pane.current) places.current.set(last.current.place, pane.current.scrollTop);
          measure();
        }}
      >
        <div ref={inner}>{children}</div>
      </div>
      {edges.above ? <div aria-hidden="true" className={mergeClasses(styles.fade, styles.above)} /> : null}
      {edges.below ? <div aria-hidden="true" className={mergeClasses(styles.fade, styles.below)} /> : null}
    </div>
  );
}
