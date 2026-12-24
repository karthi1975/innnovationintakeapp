/**
 * The row a person opened from a list, and the rows after it (in the order on screen), kept in memory for the visit. When they come back
 * to the list, it selects that row and puts focus on its link: if their own step moved it to the other group it is found there, and if it left
 * the list the next row that is still there is used. Used once, by the list that was opened from. Never kept in browser storage.
 */
export interface OpenedRow {
  id: string;
  following: readonly string[];
}

let opened: OpenedRow | null = null;

export function rememberOpened(id: string, following: readonly string[]): void {
  opened = { id, following };
}

export function peekOpened(): OpenedRow | null {
  return opened;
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
