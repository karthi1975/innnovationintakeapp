/** When the page's doubt ends (it was read again), the answers held back while it stood are saved now. */
import { useEffect, useRef } from 'react';

export function useSaveAfterDoubt(doubt: boolean, auto: { hasUnsaved: () => boolean; retry: () => void }): void {
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !doubt && auto.hasUnsaved()) auto.retry();
    was.current = doubt;
  }, [doubt, auto]);
}
