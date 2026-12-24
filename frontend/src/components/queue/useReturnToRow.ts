import { useCallback, useEffect, useRef, useState } from 'react';
import { openedFor, takeOpened } from '../../hooks/openedRow.ts';
import { useMe } from '../../hooks/queries/useMe.ts';

/**
 * Coming back to a list from the request that was opened in it. One state decides the row: the selection, the preview, the strong button
 * and the focus are all that one id, never four things that must agree.
 *
 * `pick` is that id while the return is active: the row opened (in its new place if the person's step moved it, the next row if it left),
 * found in the list drawn, so it is right from the first drawing. Active means the person has not yet pressed a key, pointed or focused a
 * row: from that moment their choice always wins, and nothing arriving later (the re-read, their own step's move) writes the selection
 * or the focus again. `select` writes the selection (the page's one selection state) at the moment the return ends.
 *
 *  - `order`: the ids on screen, in order.
 *  - `settled`: the list is final (re-read done, own step applied). The return ends then.
 *  - `list`: the list's address, so a row opened from the other list is not used.
 */
export function useReturnToRow(list: string, order: readonly string[], settled: boolean, select: (id: string) => void): string | undefined {
  const who = useMe().data?.oid;
  const [back] = useState(() => openedFor(list, who));
  const [active, setActive] = useState(back !== null);
  const pick = active && back ? [back.id, ...back.following].find((id) => order.includes(id)) : undefined;
  const pickRef = useRef(pick);
  const selectRef = useRef(select);
  useEffect(() => {
    pickRef.current = pick;
    selectRef.current = select;
  });
  const programmatic = useRef(false);

  // Set at once, not with the state: an effect waiting to run in the same commit must not act after the person has.
  const ended = useRef(false);
  const end = useCallback(() => {
    ended.current = true;
    setActive(false);
    takeOpened();
    if (pickRef.current !== undefined) selectRef.current(pickRef.current);
  }, []);
  const endRef = useRef(end);

  // The focus follows the one id, until the person does anything.
  useEffect(() => {
    if (!active || ended.current) return;
    if (pick === undefined) {
      if (settled) endRef.current();
      return;
    }
    const link = [...document.querySelectorAll<HTMLElement>('a[data-request-id]')].find((a) => a.getAttribute('data-request-id') === pick);
    // Also when the row is drawn again in another place (the person's own step moved it): the link is a new element then.
    if (link && document.activeElement !== link) {
      programmatic.current = true;
      link.focus();
      programmatic.current = false;
    }
    if (settled) endRef.current();
  }, [active, pick, settled]);

  // From the first key, point or focus the person makes, their choice wins.
  useEffect(() => {
    if (!active) return;
    const mine = (): void => end();
    const onFocusIn = (): void => {
      if (!programmatic.current) end();
    };
    document.addEventListener('keydown', mine, true);
    document.addEventListener('pointerdown', mine, true);
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      document.removeEventListener('keydown', mine, true);
      document.removeEventListener('pointerdown', mine, true);
      document.removeEventListener('focusin', onFocusIn, true);
    };
  }, [active, end]);

  return pick;
}
