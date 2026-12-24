import type { GriffelStyle } from '@fluentui/react-components';

/**
 * The one place for times and curves (D-98, docs/design/MOTION-and-titles.md). No other file writes a time in milliseconds or a
 * curve. Each name is a moment of that document; the number is the time its table gives. Coming in slows down at the end, leaving is
 * shorter. Values come twice: as numbers (for the Web Animations API) and as CSS strings (for Griffel and style sheets).
 */

/** Milliseconds. */
export const duration = {
  /** 1. A request's title travels between its row and its page heading. */
  travel: 240,
  /** 2. A row moves to its new place. */
  row: 240,
  /** 3. A domain signs off: the bar fills (120), then the tick is drawn (80): 200 in all. */
  fill: 120,
  tick: 80,
  /** 5. A line opens or closes in a list. */
  line: 200,
  lineClose: 160,
  /** 6. A kept AI draft's edge turns solid. */
  keep: 180,
  /** 7. A fold opens (160) and closes (120). */
  fold: 160,
  foldClose: 120,
  /** 8. The done note opens where the step was. */
  note: 160,
  noteClose: 120,
  /** 9. "Saving…" becomes "Saved". */
  saved: 100,
  /** 10. The reading line moves for one period; it repeats until `readingTotal`, then rests. */
  reading: 1000,
  readingTotal: 5000,
  /** 11. The lines from a request to its IT domains: 480 in all. The trunk leaves the request first (`linesLead`), then each branch takes `lineEach`. */
  lines: 480,
  linesLead: 120,
  lineEach: 240,
  /** 12. Numbers that changed fade to the new ones. */
  numbers: 120,
  /** The title that stays with you fades in. */
  titleBar: 120,
} as const;

/** Easing. Coming in decelerates, leaving accelerates, a move eases both ends. Fluent 2's curves. */
export const curve = {
  enter: 'cubic-bezier(0.1, 0.9, 0.2, 1)',
  leave: 'cubic-bezier(0.9, 0.1, 1, 0.2)',
  move: 'cubic-bezier(0.33, 0, 0.67, 1)',
} as const;

/** The same times as CSS strings, for Griffel and style sheets: `css.travel` is "240ms". */
export const css: { [K in keyof typeof duration]: string } = Object.fromEntries(Object.entries(duration).map(([k, v]) => [k, `${v}ms`])) as {
  [K in keyof typeof duration]: string;
};

/** The media query for a person who asked for less motion. */
export const reducedQuery = '@media (prefers-reduced-motion: reduce)';

/**
 * Griffel-ready: a CSS transition for a moment that is only a change of colour or opacity (6 the kept edge, 9 "Saving…" to "Saved", 12 the
 * numbers), switched off by reduced motion. `makeStyles({ edge: { ...transition('keep', ['borderTopColor', 'borderRightColor']) } })`.
 * Properties are camelCase longhands, as Griffel wants.
 */
export function transition(moment: 'keep' | 'saved' | 'numbers' | 'titleBar', properties: readonly string[]): GriffelStyle {
  const cssName = (p: string): string => p.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return {
    transitionProperty: properties.map(cssName).join(', '),
    transitionDuration: css[moment],
    transitionTimingFunction: curve.enter,
    [reducedQuery]: { transitionProperty: 'none', transitionDuration: '0s' },
  };
}

/** The class names React's `<ViewTransition>` puts on a moving thing; the style sheet gives them their time. */
export const viewClass = { travel: 'm-travel' } as const;

/**
 * Moment 11: when each of the `n` branches starts and how long it takes, so the whole picture takes `duration.lines` and no more. The
 * trunk takes the first `linesLead`; the branches then start one after another, the last one ending exactly at `duration.lines`. With one
 * branch it takes all the time that is left.
 */
export function lineTiming(n: number, index: number): { delay: number; duration: number } {
  const room = duration.lines - duration.linesLead;
  if (n <= 1) return { delay: duration.linesLead, duration: room };
  const stagger = (room - duration.lineEach) / (n - 1);
  return { delay: duration.linesLead + Math.round(index * stagger), duration: duration.lineEach };
}
