/**
 * useOverflows: whether an element's content is taller than the element (so it scrolls), kept current as the
 * element or its content change size. Used to make a scrolling pane reachable by keyboard only when it scrolls.
 * `watch` are further elements whose size reflects the content (the content's wrapper). Where `ResizeObserver`
 * does not exist the answer is `false`.
 */
import { useEffect, useState, type RefObject } from 'react';

export function useOverflows(ref: RefObject<HTMLElement | null>, watch: ReadonlyArray<RefObject<HTMLElement | null>>, active: boolean): boolean {
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!active || !el || typeof ResizeObserver === 'undefined') {
      setOverflows(false);
      return undefined;
    }
    const measure = (): void => setOverflows(el.scrollHeight > el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const w of watch) if (w.current) observer.observe(w.current);
    return () => observer.disconnect();
    // `watch` holds stable refs; only `active` and the element decide when to observe again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, active]);
  return overflows;
}
