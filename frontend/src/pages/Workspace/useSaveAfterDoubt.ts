/**
 * When the page's doubt ends (it was read again): with answers held back, they are brought up to what the server holds now the safe way a
 * conflict does it (a colleague's answer is shown, typed words and an answer someone else changed meanwhile are never overwritten) and saved by
 * themselves; with nothing held, the form simply takes the version that was read, so the next step is not "changed since you opened it".
 */
import { useEffect, useRef } from 'react';

export function useSaveAfterDoubt(
  doubt: boolean,
  auto: { hasUnsaved: () => boolean; retry: () => void; catchUp: (version: number) => Promise<boolean>; setVersion: (version: number) => void },
  readVersion: number,
): void {
  const was = useRef(false);
  const version = useRef(readVersion);
  useEffect(() => {
    version.current = readVersion;
    if (was.current && !doubt) {
      if (auto.hasUnsaved()) void auto.catchUp(0).finally(() => auto.retry());
      else auto.setVersion(readVersion);
    }
    was.current = doubt;
  }, [doubt, auto, readVersion]);
}
