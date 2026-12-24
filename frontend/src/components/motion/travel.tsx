/**
 * The travelling title (moment 1), on React's `<ViewTransition>`. (The moving row, moment 2, is in rows.tsx and does not use it:
 * Chrome does not hit-test an element a view transition has captured, so a button inside a moving row would not work while it
 * moved.)
 * - Only the title travels. The page itself does not cross-fade, and clicks keep working (see `MotionStyles`).
 * - One name, one element: the name is made from the request's id, and is switched on only for the row that was opened
 *   (and for the heading it lands on). Everything else has the name switched off (`"none"`), so two elements never share a live name.
 * - Only a person's own action starts one: `useTravel` wraps it in `startTransition`. Data that arrives from
 *   TanStack Query is a plain update, which never starts a view transition.
 * - Reduced motion, or a browser without view transitions, runs the action at once with no transition.
 */
import { makeStaticStyles, makeStyles, mergeClasses } from '@fluentui/react-components';
import { cloneElement, startTransition, useCallback, useSyncExternalStore, ViewTransition, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { surface } from '../../theme/semantic.ts';
import { css, curve, viewClass } from '../../theme/motion.ts';
import { useReducedMotion } from './useReducedMotion.ts';

// ── which request was opened last ──
let lastOpened: string | null = null;
const listeners = new Set<() => void>();
const setLastOpened = (id: string | null): void => {
  if (lastOpened === id) return;
  lastOpened = id;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** The id of the request whose title last travelled: the row to meet when the person goes back. */
export function useLastOpened(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => lastOpened,
    () => null,
  );
}
/** For tests. */
export function resetTravel(): void {
  setLastOpened(null);
}

const supportsViewTransitions = (): boolean => typeof document !== 'undefined' && 'startViewTransition' in document;

/**
 * True while a title or a row is still moving. A second press then applies at once and starts no second movement: React would hold the
 * second transition until the first one ended, and a button never waits on a movement.
 */
function moving(): boolean {
  return (
    typeof document.getAnimations === 'function' &&
    document.getAnimations().some((a) => (a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition'))
  );
}

/**
 * Open a request so its title travels: `go(id, () => navigate(...))`. The row and the heading are named before the page changes,
 * then the change runs as a transition. With reduced motion, or no browser support, it just runs.
 */
export function useTravel(): (id: string, run: () => void) => void {
  const reduced = useReducedMotion();
  return useCallback(
    (id, run) => {
      if (reduced || !supportsViewTransitions() || moving()) {
        setLastOpened(id);
        run();
        return;
      }
      flushSync(() => setLastOpened(id));
      startTransition(run);
    },
    [reduced],
  );
}

const NONE = 'none';

export interface AppTravelTitleProps {
  /** The request's id. */
  id: string;
  /** Marks the heading on the request's page. Like a row it is named only while its request is the one last opened. */
  heading?: boolean | undefined;
  /**
   * What the title stands on, so its picture is opaque while it crosses other words: 'page' (the grey page, the default) or 'card' (a white
   * pane or card). Give the colour the title has behind it where it starts and where it ends.
   */
  ground?: 'page' | 'card' | undefined;
  /** One element that takes a `className`: the title (a link or a heading). It is shrunk to its words, so what travels is the title and not the width of its line. */
  children: ReactElement<{ className?: string | undefined }>;
}

const useTitleStyles = makeStyles({
  fit: { width: 'fit-content', maxWidth: '100%' },
});

/**
 * The view-transition class of a title, or "none". A title is named only while its request is the one last opened (`useTravel` sets
 * that before it runs): a heading on a page opened from an address, or reached by the browser's back button, has no partner to meet,
 * so it is not named and cannot fade out alone. Never named with reduced motion.
 */
export function travelClass({ id, last, ground, reduced }: { id: string; last: string | null; ground: 'page' | 'card'; reduced: boolean }): string {
  return last === id && !reduced ? `${viewClass.travel} ${viewClass[ground]}` : NONE;
}

/** Wraps the one element that holds a request's title. */
export function AppTravelTitle({ id, ground = 'page', children }: AppTravelTitleProps) {
  const styles = useTitleStyles();
  const last = useLastOpened();
  const reduced = useReducedMotion();
  // Named only for the title that was opened, and never with reduced motion: then React starts no view transition at all.
  const travel = travelClass({ id, last, ground, reduced });
  return (
    <ViewTransition name={`request-${id}`} default={NONE} share={travel} enter={NONE} exit={NONE} update={NONE}>
      {cloneElement(children, { className: mergeClasses(styles.fit, children.props.className) })}
    </ViewTransition>
  );
}

/**
 * The style sheet of a view transition. The page (the "root" picture) is not cross-faded: the old one is not shown and the new one
 * stands at once, so only the named titles and rows travel. The whole layer lets clicks through, so a button works at every moment.
 * Reduced motion switches every pseudo-element animation off.
 */
export const VIEW_TRANSITION_CSS = `
::view-transition-group(root) { animation: none; }
::view-transition-old(root) { animation: none; opacity: 0; }
::view-transition-new(root) { animation: none; mix-blend-mode: normal; }
::view-transition { pointer-events: none; }
::view-transition-group(*.${viewClass.travel}) { animation-duration: ${css.travel}; animation-timing-function: ${curve.move}; }
::view-transition-old(*.${viewClass.travel}), ::view-transition-new(*.${viewClass.travel}) { animation-duration: ${css.travel}; }
::view-transition-group(*.${viewClass.page}) { background-color: ${surface.page}; }
::view-transition-group(*.${viewClass.card}) { background-color: ${surface.card}; }
@media (prefers-reduced-motion: reduce) {
  ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; }
}
`;

/**
 * Fluent parts that loop on their own, stood still with reduced motion, once for the whole app. Fluent's own reduced-motion rule slows the
 * spinner to 1.8 s but still turns it. Spinner: the turning element and its tail with the tail's two arcs. Skeleton: the shimmer. ProgressBar:
 * the bar that slides while no value is given (a bar with a value does not loop). The words stay: the label is not touched.
 */
export const LOOPING_PARTS_CSS = `@media (prefers-reduced-motion: reduce) {
  .fui-Spinner__spinner, .fui-Spinner__spinner::before, .fui-Spinner__spinner::after,
  .fui-Spinner__spinnerTail, .fui-Spinner__spinnerTail::before, .fui-Spinner__spinnerTail::after,
  .fui-SkeletonItem, .fui-SkeletonItem::after, .fui-SkeletonItem::before,
  .fui-ProgressBar__bar, .fui-ProgressBar__bar::before, .fui-ProgressBar__bar::after { animation: none !important; }
}
`;

const useStaticStyles = makeStaticStyles(`${VIEW_TRANSITION_CSS}\n${LOOPING_PARTS_CSS}`);

/** Draw once, high in the app: the page's own cross-fade is switched off and the transitions get their time. */
export function MotionStyles(): null {
  useStaticStyles();
  return null;
}
