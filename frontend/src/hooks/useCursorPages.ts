/**
 * useCursorPages: the client-side cursor stack for a cursor-paged list (D-52). The server hands back an
 * opaque cursor for the page after the one it just sent; the stack remembers the cursor each page was
 * loaded with, so "Previous" is a pop and needs nothing from the server. Page 1 has no cursor.
 * It holds only cursors, never list data. Reusable for any paged list (requests 10, history 20, queue 25).
 */
import { useCallback, useState } from 'react';

export interface CursorPages {
  /** The cursor to load the current page with; undefined on the first page. */
  cursor: string | undefined;
  /** Zero-based. */
  pageIndex: number;
  /** Moves to the next page, given the cursor the server returned. A missing cursor means there is no next page. */
  next: (nextCursor: string | undefined) => void;
  previous: () => void;
  reset: () => void;
}

export function useCursorPages(): CursorPages {
  const [stack, setStack] = useState<readonly string[]>([]);
  const next = useCallback((nextCursor: string | undefined) => {
    if (nextCursor !== undefined) setStack((s) => [...s, nextCursor]);
  }, []);
  const previous = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const reset = useCallback(() => setStack([]), []);
  return { cursor: stack.at(-1), pageIndex: stack.length, next, previous, reset };
}
