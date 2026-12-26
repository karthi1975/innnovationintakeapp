/** The words of the editor page that are not saved yet, and when the page itself lets them go: on discard, and for the item whose colleague's version the person takes. */
import { useMemo } from 'react';
import { useKeptStore, type KeptStore } from '../../components/admin/keptWords.ts';
import { outlineOf, rowsOf } from '../../components/admin/outlineModel.ts';
import type { DraftEditor } from '../../components/admin/useDraftEditor.ts';

export interface KeptWords {
  store: KeptStore;
  /** The items with such words, by entity key. */
  items: ReadonlySet<string>;
  /** The item whose colleague's version is shown now. */
  replaced: string | null;
  /** "Keep theirs" of the conflict. */
  dismissConflict: () => void;
}

export function useKeptWords({ definition, status, conflict, dismissConflict }: DraftEditor): KeptWords {
  const replaced = conflict?.theirsShown === true ? conflict.entity : null;
  // While a save is on its way (or failed) an item may only seem to be gone.
  const settled = status === null || status.kind === 'saved';
  const all = useMemo(
    () =>
      settled
        ? new Set(
            outlineOf(definition)
              .flatMap(rowsOf)
              .map((r) => r.key),
          )
        : null,
    [definition, settled],
  );
  const { store, kept } = useKeptStore(all, replaced);
  return {
    store,
    items: kept,
    replaced,
    dismissConflict: () => {
      if (conflict) store.forget(conflict.entity);
      dismissConflict();
    },
  };
}
