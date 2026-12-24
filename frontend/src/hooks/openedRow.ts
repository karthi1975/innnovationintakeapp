import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useMe } from './queries/useMe.ts';

/**
 * The row a person opened from a list, and the rows after it (in the order on screen), kept in memory. It holds only for the way back from
 * that request's own pages (its page, workspace, governance, review): any other arrival at the list, a press in the menu, a link from
 * elsewhere, or a different person signing in, clears it. Never kept in browser storage.
 */
export interface OpenedRow {
  id: string;
  following: readonly string[];
  /** The list it was opened from ("/" or "/domains"). */
  list: string;
  /** The person who opened it. */
  who: string | undefined;
  /** Set by the guard once the arrival at the list was seen to be the way back: a list that mounts later in that visit (after the person is known) still reads it. */
  confirmed?: boolean;
}

let opened: OpenedRow | null = null;

export function rememberOpened(id: string, following: readonly string[], list: string, who: string | undefined): void {
  opened = { id, following, list, who };
}

export function peekOpened(list: string): OpenedRow | null {
  return opened !== null && opened.list === list ? opened : null;
}

export function takeOpened(): void {
  opened = null;
}

/** The ids after `id` in the order shown: where "the next row" is found when the opened one is gone. */
export function idsAfter(order: readonly string[], id: string): string[] {
  const at = order.indexOf(id);
  return at < 0 ? [] : order.slice(at + 1);
}

/** For tests. */
export const resetOpened = takeOpened;

const ownPage = (path: string, id: string): boolean => path === `/submissions/${id}` || path.startsWith(`/submissions/${id}/`);

/**
 * Pure rule, for the guard: the route moved from `from` to `to`; does the remembered row survive? Yes while the person is on that request's
 * own pages, and on the arrival back at its list from them. Every other arrival clears it.
 */
export function survives(row: OpenedRow, from: string | null, to: string): boolean {
  if (ownPage(to, row.id)) return true;
  return to === row.list && from !== null && ownPage(from, row.id);
}

/** Where the person was before the route they are on now, and who they are. Set after each change of route, so a list drawing in the change still reads the route it came from. */
let before: string | null = null;

/** What the list reads when it opens: the row remembered, if the person arrived from that request's own pages. Whether it is the same person is checked by the list, once the person is known. */
export function openedFor(list: string): OpenedRow | null {
  const row = peekOpened(list);
  return row !== null && (row.confirmed === true || survives(row, before, list)) ? row : null;
}

/**
 * Mounted once, in the frame. After each change of route it clears the remembered row when the arrival was not the way back from that
 * request's own pages, and when the person is not the one who opened it.
 */
export function useOpenedRowGuard(): void {
  const { pathname } = useLocation();
  const oid = useMe().data?.oid;
  useEffect(() => {
    if (opened !== null && (opened.who !== oid || !survives(opened, before, pathname))) takeOpened();
    else if (opened !== null && pathname === opened.list) opened.confirmed = true;
    if (before !== pathname) before = pathname;
  }, [pathname, oid]);
}

/** For tests: forget where the person was. */
export function resetGuard(): void {
  before = null;
  takeOpened();
}
