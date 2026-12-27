import { useEffect, useState } from 'react';

/**
 * The height of what the person can really see, in CSS pixels: the visual viewport, which an on-screen keyboard shrinks (a phone's `dvh`
 * does not always follow it). Undefined where the browser does not tell; the box then uses `dvh`.
 */
export function useVisibleHeight(active: boolean): number | undefined {
  const [height, setHeight] = useState<number | undefined>(() => (active ? window.visualViewport?.height : undefined));
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return undefined;
    const read = (): void => setHeight(Math.round(viewport.height));
    read();
    viewport.addEventListener('resize', read);
    viewport.addEventListener('scroll', read);
    return () => {
      viewport.removeEventListener('resize', read);
      viewport.removeEventListener('scroll', read);
    };
  }, [active]);
  return active ? height : undefined;
}
