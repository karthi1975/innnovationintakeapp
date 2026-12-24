import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { openedFor, rememberOpened, takeOpened, idsAfter } from '../../hooks/openedRow.ts';
import { useMe } from '../../hooks/queries/useMe.ts';

const link = (id: string): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('a[data-request-id]')].find((a) => a.getAttribute('data-request-id') === id);
const lost = (el: Element | null): boolean => el === null || el === document.body;
const inPane = (el: Element | null): boolean => el?.closest('[data-pane-body],[data-pane-footer]') != null;

export interface QueueSelection {
  /** The one selected request: the preview, the strong button and the focus are all this. Undefined only when the list is empty. */
  selectedId: string | undefined;
  /** The person's choice. The only write besides "the selected row left the list". */
  select: (id: string | undefined) => void;
  /** Call when a row is opened: remembers it, and the rows after it, for the way back. */
  opened: (id: string) => void;
}

/**
 * Everything the two queue pages share about which request is selected and where focus is: arrival from a request, the selection, the
 * next row, and focus. One hook, so the pages cannot differ.
 *
 *  - Arrival: on the way back from that request's own pages, the row opened is the first value of the selection, worked out in the page's
 *    first render from what was remembered, before any list is read. It is used only for the person who opened it (while the person is
 *    not known yet, nothing is decided).

 *  - The address (`initial`) is the first value only when nobody came back from a request: the row opened wins over an older address.
 *  - A different list (`listKey`: another type, "Only mine" on or off) keeps the chosen row when it is in the new list, and otherwise selects the first.
 *  - After that only two things write the selection: the person's choice, and "the selected row has left the list", which selects the row
 *    that came next after it in the order last drawn (the first row when none is left).
 *  - Focus follows the selection in three cases and never otherwise: once on arrival, when the row's link first appears and nothing has
 *    focus; when the selected request changes (a row to another row, or to none) while focus was on the selection or in its pane; and when the
 *    same row is drawn again in another place while focus was on it. The first time a row IS selected (a first visit) is not a change.
 *
 * `rows` are the ids on screen in order; `loaded` says the list has been read; `list` is the list's address; `initial` is a deep link.
 */
export function useQueueSelection(list: string, rows: readonly string[], loaded: boolean, initial: string | undefined, listKey: string): QueueSelection {
  const who = useMe().data?.oid;
  const [snap] = useState(() => openedFor(list));
  const arrival = snap !== null && who !== undefined && snap.who === who ? snap : null;
  const [own, setOwn] = useState<{ id: string | undefined } | null>(null);
  const base = own ? own.id : (arrival?.id ?? initial);
  const key = rows.join('\n');
  const [memory, setMemory] = useState<{ listKey: string; key: string; rows: readonly string[] }>(() => ({ listKey, key: '', rows: snap ? [snap.id, ...snap.following] : [] }));
  // Another list: the order last drawn belongs to the old one, so "the next row" has nothing to follow.
  const order = memory.listKey === listKey ? memory.rows : [];
  if (memory.listKey !== listKey) setMemory({ listKey, key: '', rows: [] });

  // The selected row has left the list: the next one after it, in the order last drawn.
  if (loaded && base !== undefined && !rows.includes(base)) {
    const at = order.indexOf(base);
    setOwn({ id: at < 0 ? undefined : order.slice(at + 1).find((id) => rows.includes(id)) });
  }
  if (loaded && memory.listKey === listKey && key !== memory.key) setMemory({ listKey, key, rows });
  const selectedId = base !== undefined && (rows.includes(base) || !loaded) ? base : loaded ? rows[0] : undefined;

  useEffect(() => takeOpened(), []);

  // Focus.
  const arrived = useRef(arrival !== null);
  const before = useRef<string | undefined>(undefined);
  const onSelection = useRef(false);
  useLayoutEffect(() => {
    const active = document.activeElement;
    const el = selectedId === undefined ? undefined : link(selectedId);
    if (arrived.current && el) {
      arrived.current = false;
      if (lost(active)) el.focus();
    } else if (before.current !== selectedId && before.current !== undefined && onSelection.current && active !== el) {
      (el ?? document.querySelector<HTMLElement>('[data-list-heading]'))?.focus();
    } else if (selectedId !== undefined && before.current === selectedId && onSelection.current && lost(active)) {
      el?.focus();
    }
    before.current = selectedId;
    const now = document.activeElement;
    onSelection.current = inPane(now) || (selectedId !== undefined && now === link(selectedId));
  });

  return {
    selectedId,
    select: (id) => setOwn({ id }),
    opened: (id) => {
      rememberOpened(id, idsAfter(rows, id), list, who);
    },
  };
}
