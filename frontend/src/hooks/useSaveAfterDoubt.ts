/**
 * When the page's doubt ends (it was read again): with answers held back, they are brought up to what the server holds now the safe way a
 * conflict does it (a colleague's answer is shown, typed words and an answer someone else changed meanwhile are never overwritten) and saved by
 * themselves; with nothing held, the form reads the answers too (the version comes with them).
 */
import { useEffect, useRef } from 'react';

export function useSaveAfterDoubt(
  doubt: boolean,
  auto: { hasUnsaved: () => boolean; retry: () => void; catchUp: (version: number) => Promise<boolean> },
  readVersion: number,
): void {
  const was = useRef(false);
  const version = useRef(readVersion);
  useEffect(() => {
    version.current = readVersion;
    if (was.current && !doubt) {
      // A version is taken only together with its answers: the read brings both. If it fails the form keeps its old version, so the next save is
      // refused as stale (never accepted over a colleague's answer), and what is held is tried again.
      const held = auto.hasUnsaved();
      void auto.catchUp(0).finally(() => {
        if (held) auto.retry();
      });
    }
    was.current = doubt;
  }, [doubt, auto, readVersion]);
}
