import { useEffect, useState } from 'react';

/**
 * The height of what the person can really see, and how far down the page that part starts (`offsetTop`: the keyboard on some phones pushes the page up instead of shrinking it), in CSS pixels: the visual viewport, which an on-screen keyboard shrinks (a phone's `dvh`
 * does not always follow it). Undefined where the browser does not tell; the box then uses `dvh`.
 */
export function useVisibleHeight(active: boolean): { height: number; top: number } | undefined {
  const [seen, setSeen] = useState<{ height: number; top: number } | undefined>(() =>
    active && window.visualViewport ? { height: window.visualViewport.height, top: window.visualViewport.offsetTop } : undefined,
  );
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return undefined;
    const read = (): void => setSeen({ height: Math.round(viewport.height), top: Math.round(viewport.offsetTop) });
    read();
    viewport.addEventListener('resize', read);
    viewport.addEventListener('scroll', read);
    return () => {
      viewport.removeEventListener('resize', read);
      viewport.removeEventListener('scroll', read);
    };
  }, [active]);
  return active ? seen : undefined;
}
