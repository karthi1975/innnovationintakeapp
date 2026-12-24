/**
 * The place that keeps its size (D-98, moment 3): when `held` turns true (the sign-off was just recorded) the place keeps the height it had
 * a moment before, so the sign-off dock never moves and nothing near it is pushed while the bar fills and the tick is drawn. It lets go when
 * `held` turns false again (a withdrawal). Nothing is held for a page that opens already held. It moves nothing itself.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function KeepSize({ held, children }: { held: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const before = useRef(0);
  const was = useRef(held);
  // The height is set on the element itself, not through React, so nothing is drawn twice for it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!held) {
      before.current = el.offsetHeight;
      el.style.minHeight = '';
    } else if (!was.current && before.current > 0) {
      el.style.minHeight = `${before.current}px`;
    }
    was.current = held;
  });
  return (
    <div ref={ref} data-keep-size="">
      {children}
    </div>
  );
}
