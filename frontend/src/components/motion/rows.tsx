/**
 * The moving row (moment 2): a person's own step moves a row to another group and the rows below close up, each sliding to its new place
 * in 240 ms on `transform` only (first, last, invert, play). The row stays a real element all the way, so a button inside it works at
 * every moment of the movement. (A view transition cannot do this: Chrome does not hit-test an element it has captured.)
 * - `useOwnAction()` gives `own(run)`: wrap the change a person asked for, `own(() => setStage(...))`. Data that arrives does not go
 *   through it, so it never moves a row.
 * - `<AppMovingRow id>` marks one row (an attribute on its element) so `own` can find where it was and where it is now.
 * - Press again mid-move: the new move starts from where each row is seen to be, and the state is the last one asked for.
 * - Reduced motion: `own(run)` is just `run()`.
 */
import { cloneElement, useCallback, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { curve, duration } from '../../theme/motion.ts';
import { surface } from '../../theme/semantic.ts';
import { reducedNow } from './useReducedMotion.ts';

const ATTRIBUTE = 'data-moving-row';
const flights = new Map<string, Animation>();

const rowsNow = (): Map<string, HTMLElement> =>
  new Map(Array.from(document.querySelectorAll<HTMLElement>(`[${ATTRIBUTE}]`), (el) => [el.getAttribute(ATTRIBUTE) ?? '', el]));
const where = (rows: Map<string, HTMLElement>): Map<string, DOMRect> => new Map([...rows].map(([id, el]) => [id, el.getBoundingClientRect()]));

/**
 * While a row flies it must not be see-through (its words would overlap the row it crosses) and it lies above the others (the further it travels, the higher). It keeps
 * the colour it has at rest (a selected row is darker), or the page's if it has none. All of it is let go when the flight ends or is
 * cancelled, so nothing remains.
 */
function lift(el: HTMLElement, distance: number): () => void {
  const was = { position: el.style.position, zIndex: el.style.zIndex, backgroundColor: el.style.backgroundColor };
  const own = getComputedStyle(el);
  const painted = own.backgroundColor && !/^(transparent|rgba\(\s*0,\s*0,\s*0,\s*0\s*\))$/.test(own.backgroundColor);
  if (own.position === 'static' || own.position === '') el.style.position = 'relative';
  el.style.zIndex = String(1 + Math.round(distance)); // the row that travels furthest lies above the ones it crosses
  el.style.backgroundColor = painted ? own.backgroundColor : surface.page;
  return () => {
    el.style.position = was.position;
    el.style.zIndex = was.zIndex;
    el.style.backgroundColor = was.backgroundColor;
  };
}

/** Run a change a person asked for, and slide every row that it moved. */
function moveRows(run: () => void): void {
  const found = reducedNow() || typeof Element.prototype.animate !== 'function' ? new Map<string, HTMLElement>() : rowsNow();
  if (found.size === 0) {
    run();
    return;
  }
  // Where each row is seen now, including any row still on its way from an earlier move; then those are let go, so the next
  // measure is of the places the rows will rest in.
  const before = where(found);
  flights.forEach((a) => a.cancel());
  flights.clear();
  flushSync(run);
  const now = rowsNow();
  const after = where(now);
  after.forEach((rect, id) => {
    const was = before.get(id);
    const el = now.get(id);
    if (!was || !el) return;
    const dx = was.left - rect.left;
    const dy = was.top - rect.top;
    if (dx === 0 && dy === 0) return;
    const flight = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: duration.row, easing: curve.move });
    const drop = lift(el, Math.hypot(dx, dy));
    flights.set(id, flight);
    flight.oncancel = drop;
    flight.onfinish = () => {
      flight.cancel();
      if (flights.get(id) === flight) flights.delete(id);
    };
  });
}

/** `own(() => change())`: a person's own step that may move rows. */
export function useOwnAction(): (run: () => void) => void {
  return useCallback((run) => moveRows(run), []);
}

export interface AppMovingRowProps {
  id: string;
  /** One element: the row. It is marked, not wrapped, so layout is unchanged. */
  children: ReactElement<Record<string, unknown>>;
}

/** Marks one row of a list that a person's own step can move to another place. */
export function AppMovingRow({ id, children }: AppMovingRowProps) {
  return cloneElement(children, { [ATTRIBUTE]: id });
}
