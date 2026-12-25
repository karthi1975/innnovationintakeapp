/** Folding two edits of one item into one: what "Try again" and "Reapply mine" send when more than one change waits. */
import { ID_FIELD, type DefinitionEdit } from '@intake/shared/definitions/edits';

type Loose = Record<string, unknown>;

/** One edit that does what `older` then `newer` do to the same item, or null when they cannot be folded together. */
export function mergeEdits(older: DefinitionEdit, newer: DefinitionEdit): DefinitionEdit | null {
  if (newer.op !== 'update') return null;
  const drop = (o: Loose, keys: readonly string[] | undefined): Loose => {
    const copy = { ...o };
    for (const k of keys ?? []) delete copy[k];
    return copy;
  };
  if (older.op === 'update' && older.collection === newer.collection && older.id === newer.id) {
    const set = drop({ ...(older.set as Loose | undefined), ...(newer.set as Loose | undefined) }, newer.clear);
    const clear = [...new Set([...(older.clear ?? []).filter((k) => !(k in ((newer.set as Loose | undefined) ?? {}))), ...(newer.clear ?? [])])];
    return { ...newer, set, ...(clear.length > 0 ? { clear } : { clear: undefined }) } as DefinitionEdit;
  }
  if (older.op === 'add' && older.collection === newer.collection && String((older.item as unknown as Loose)[ID_FIELD[older.collection]]) === newer.id) {
    const item = drop({ ...(older.item as unknown as Loose), ...(newer.set as Loose | undefined) }, newer.clear);
    return { ...older, item } as unknown as DefinitionEdit;
  }
  return null;
}
