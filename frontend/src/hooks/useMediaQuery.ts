/**
 * useMediaQuery: whether a CSS media query matches now, and when it changes. For behaviour CSS cannot do
 * (the step bar becoming a menu on a narrow screen). Where `matchMedia` does not exist (a test DOM) the
 * answer is `false`, which is the wide layout.
 */
import { useEffect, useState } from 'react';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const list = window.matchMedia(query);
    const update = (): void => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}
