/**
 * Something to do when the browser goes Back or Forward, before the page moves. The window calls its listeners in the order they were added (capture
 * or not), and the router draws the new page inside its own: so this listens first. `router/index.tsx` imports this file, which runs before a router
 * is made. It does nothing on a page that has not asked.
 */
import { useEffect } from 'react';

const asked = new Set<() => void>();
window.addEventListener('popstate', () => asked.forEach((run) => run()));

/** `run` must not change between drawings (a module function, or one kept with `useCallback`). */
export function useBeforeBack(run: () => void): void {
  useEffect(() => {
    asked.add(run);
    return () => void asked.delete(run);
  }, [run]);
}
