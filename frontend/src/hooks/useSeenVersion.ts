/**
 * The version of a record that this page's person has SEEN: what a write is conditional on. A read that arrives under their choices (a window
 * focus, a reconnect, another panel's save, the list) shows newer data but is not seen by them: sending its version would overwrite a colleague's
 * change without a word. So the version is the one the page opened with, moved only by
 *   - the person's own write (`own`) and a read they asked for (Reload: `own`, too);
 *   - the command bar's "Assign to me" on this record, when it is exactly one further (it was their own step);
 *   - what their own door save or score decision moved, and only that (see `OwnMove`): a read taken after it also holds a colleague's change, so
 *     the version of the read is never taken as it is.
 * Any other change meets the server's 409 and the page says "This request changed", keeping the choices.
 */
import { useEffect, useRef } from 'react';
import { discardNotes, takeBarAssign, takeOwnMoves } from './stepRecord.ts';

export interface SeenVersion {
  /** The version to send with a write. */
  get: () => number;
  /** The person's own write, or a read they asked for, left the record at `version`. */
  own: (version: number) => void;
}

export function useSeenVersion(version: number | undefined, id: string, scope = 'request'): SeenVersion {
  const seen = useRef<number | undefined>(undefined);
  const latest = useRef(version);
  // Taken once the first read is drawn (after the render, before the person can do anything), and never again from a read.
  useEffect(() => {
    latest.current = version;
    if (seen.current === undefined && version !== undefined) {
      seen.current = version;
      discardNotes(id, scope); // anything noted before this first read is from an earlier visit
    }
  });
  useEffect(() => () => discardNotes(id, scope), [id, scope]);
  return {
    get: () => {
      for (const m of takeOwnMoves(id, scope)) {
        const s = seen.current;
        if (s === undefined) continue;
        if (m.kind === 'exact') {
          if (m.version === s + 1) seen.current = m.version;
        } else if (m.next.version === s + 1 && m.prev.version === s && !m.prev.mine && m.next.mine) seen.current = m.next.version;
      }
      const bar = takeBarAssign(id, scope);
      if (seen.current !== undefined && bar === seen.current + 1) seen.current = bar;
      return seen.current ?? latest.current ?? 0;
    },
    own: (v) => {
      seen.current = Math.max(seen.current ?? 0, v); // never backwards
    },
  };
}
