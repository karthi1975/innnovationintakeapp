/**
 * A foot that scrolls inside itself (`AppTwoPane`, `capEndFooter`): when a message (`role="alert"`) appears in it, the foot scrolls just enough
 * to show the message whole, together with the button that was pressed. Only the foot scrolls and the cursor is not moved. When both do not fit,
 * the message wins. It acts once, as a message appears: the person can scroll away from it.
 */
import { useEffect, type RefObject } from 'react';

const ALERT = '[role="alert"]';
/** On a part that stays at the top of the foot while the rest scrolls under it (the coordinator's "This request changed"). */
export const STAYS = 'data-foot-stays';

interface Span {
  top: number;
  bottom: number;
}
const spanOf = (el: Element): Span => el.getBoundingClientRect();
const both = (a: Span, b: Span): Span => ({ top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) });

const SETTLES_MS = 600;
/**
 * Calls `show` again while the given elements still change size: a message is measured on one line, then breaks into more, a moment after it is
 * drawn. Ends by itself, and at once when the person scrolls, presses or types.
 */
export function whileSettling(elements: readonly Element[], show: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  const events = ['wheel', 'pointerdown', 'touchstart', 'keydown'] as const;
  const observer = new ResizeObserver(show);
  const stop = (): void => {
    observer.disconnect();
    window.clearTimeout(timer);
    for (const e of events) document.removeEventListener(e, stop, true);
  };
  const timer = window.setTimeout(stop, SETTLES_MS);
  for (const e of events) document.addEventListener(e, stop, { capture: true, passive: true });
  for (const el of elements) observer.observe(el);
  return stop;
}

/** How far to scroll so that `what` is inside `room`: nothing when it is, the least that shows it otherwise, its top when it is taller than the room. */
export function scrollFor(what: Span, room: Span): number {
  if (what.top < room.top || what.bottom - what.top > room.bottom - room.top) return what.top - room.top;
  return what.bottom > room.bottom ? what.bottom - room.bottom : 0;
}

/** The button the person pressed (it has the cursor), or the first one that is not in a message. */
const buttonOf = (foot: HTMLElement): Element | undefined => {
  const at = document.activeElement;
  if (at instanceof HTMLButtonElement && foot.contains(at) && at.closest(ALERT) === null) return at;
  return [...foot.querySelectorAll('button')].find((b) => b.closest(ALERT) === null);
};

export function useShowsMessages(ref: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const foot = ref.current;
    if (!active || !foot || typeof MutationObserver === 'undefined') return undefined;
    const show = (added: readonly Element[]): void => {
      const stays = foot.querySelector<HTMLElement>(`[${STAYS}]`);
      const covered = stays?.offsetHeight ?? 0;
      // The browser's own scrolling (Tab, typing) leaves the same room.
      foot.style.scrollPaddingTop = covered > 0 ? `${covered}px` : '';
      const messages = added.filter((a) => a.isConnected && stays?.contains(a) !== true);
      const last = messages.at(-1);
      const pressed = buttonOf(foot);
      if (last === undefined) {
        // Only the part that stays appeared: it is in sight by itself; the button may have been pushed out by it.
        if (added.length > 0 && pressed) scroll(spanOf(pressed), covered);
        return;
      }
      const room = foot.clientHeight - covered;
      const wanted = messages.map(spanOf).reduce(both);
      const tries = [...(pressed ? [both(wanted, spanOf(pressed)), both(spanOf(last), spanOf(pressed))] : []), wanted, spanOf(last)];
      scroll(tries.find((t) => t.bottom - t.top <= room) ?? spanOf(last), covered);
    };
    const scroll = (what: Span, covered: number): void => {
      const top = foot.getBoundingClientRect().top + foot.clientTop;
      const by = scrollFor(what, { top: top + covered, bottom: top + foot.clientHeight });
      if (by !== 0) foot.scrollTop += by;
    };
    let settled = (): void => undefined;
    const observer = new MutationObserver((records) => {
      const added = records.flatMap((r) => [...r.addedNodes]).flatMap((n) => (n instanceof Element ? [...(n.matches(ALERT) ? [n] : []), ...n.querySelectorAll(ALERT)] : []));
      if (added.length === 0 && foot.style.scrollPaddingTop === '') return;
      settled();
      show(added);
      if (added.length > 0) settled = whileSettling([foot, ...added], () => show(added));
    });
    observer.observe(foot, { childList: true, subtree: true });
    return () => {
      settled();
      observer.disconnect();
    };
  }, [ref, active]);
}
