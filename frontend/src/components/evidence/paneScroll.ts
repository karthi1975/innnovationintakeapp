/**
 * Moving a pane's own scroll box to a target (ARCH-evidence-desk ADR-E4). Never the window, and only when the target is not
 * already in clear view. The browser's smooth scrolling has no set duration, so this is a small timed function (180 ms,
 * ease-out). With reduced motion the pane jumps.
 */

/** The one duration of the three moments that move: the pane, the mark fading in, a dotted edge turning solid. */
export const MOVE_MS = 180;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** How far from the pane's edge a target must be to count as in clear view when `scrollPaneTo` asks (in CSS pixels, a number). */
export const CLEAR_MARGIN = 8;

/** True when the target sits wholly inside the pane's visible box, at least `margin` from its edges. */
export function isInClearView(pane: HTMLElement, target: HTMLElement, margin = 0): boolean {
  const p = pane.getBoundingClientRect();
  const t = target.getBoundingClientRect();
  return t.top >= p.top + margin && t.bottom <= p.top + pane.clientHeight - margin;
}

/** The nearest ancestor that scrolls on its own (overflow-y auto or scroll), or null. Never the page itself. */
export function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node !== null && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') return node;
  }
  return null;
}

/** The scrollTop that shows the target: centred when it fits, else its top edge at the top of the pane. */
function destination(pane: HTMLElement, target: HTMLElement): number {
  const p = pane.getBoundingClientRect();
  const t = target.getBoundingClientRect();
  const offset = t.top - p.top + pane.scrollTop;
  const wanted = t.height < pane.clientHeight ? offset - (pane.clientHeight - t.height) / 2 : offset;
  return Math.max(0, Math.min(wanted, pane.scrollHeight - pane.clientHeight));
}

/**
 * Scrolls `pane` so `target` shows, unless it is already in clear view (not touching the pane's edge). The caller names the thing that must
 * be seen: the marked words, not the answer that holds them. Returns a function that stops a move in progress.
 */
export function scrollPaneTo(pane: HTMLElement, target: HTMLElement): () => void {
  if (isInClearView(pane, target, CLEAR_MARGIN)) return () => undefined;
  const to = destination(pane, target);
  if (prefersReducedMotion()) {
    pane.scrollTop = to;
    return () => undefined;
  }
  const from = pane.scrollTop;
  const began = performance.now();
  let stopped = false;
  const step = (): void => {
    if (stopped) return;
    const k = Math.min(1, (performance.now() - began) / MOVE_MS);
    pane.scrollTop = from + (to - from) * (1 - (1 - k) ** 3);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return () => {
    stopped = true;
  };
}
