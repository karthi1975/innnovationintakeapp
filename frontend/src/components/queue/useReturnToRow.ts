import { useEffect, useRef, useState } from 'react';
import { peekOpened, takeOpened } from '../../hooks/openedRow.ts';
import { focusAfterShow } from './focusAfterShow.ts';

/**
 * Coming back to a list from the request that was opened in it: the row opened is selected again, and focus goes to its link (to the
 * list's heading when no row is left). Returns the id to select, or undefined (no row was opened from here, or none of its rows is on the list).
 *  - `order`: the ids on screen, in order. The row is looked up in this, so a row moved to the other group is found in its new place.
 *  - `settled`: the list is drawn and nothing is about to change it (the re-read is done, the person's own step is applied). Focus waits
 *    for this, so it is not lost when a row is drawn again in another place.
 */
export function useReturnToRow(order: readonly string[], settled: boolean): string | undefined {
  const [back] = useState(peekOpened);
  const done = useRef(false);
  const candidates = back ? [back.id, ...back.following] : [];
  const pick = candidates.find((id) => order.includes(id));
  useEffect(() => {
    if (!back || done.current || !settled) return;
    done.current = true;
    takeOpened();
    focusAfterShow(candidates);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the list first settles
  }, [back, settled]);
  return pick;
}
