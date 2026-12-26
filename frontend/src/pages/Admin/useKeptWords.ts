/** The words of the editor page that are not saved yet, and when the page itself lets them go: on discard, and for the item whose colleague's version the person takes. */
import { useMemo } from 'react';
import { useKeptStore, type KeptStore } from '../../components/admin/keptWords.ts';
import type { QuestionInWriting } from '../../components/admin/NewQuestion.tsx';
import { useUnsaved } from '../../components/layout/unsaved/index.ts';
import { outlineOf, rowsOf } from '../../components/admin/outlineModel.ts';
import type { DraftEditor } from '../../components/admin/draftEditor.ts';

export interface KeptWords {
  store: KeptStore;
  /** The items with such words, by entity key. */
  items: ReadonlySet<string>;
  /** The item whose colleague's version is shown now. */
  replaced: string | null;
  /** "Keep theirs" of the conflict. */
  dismissConflict: () => void;
}

export function useKeptWords({ definition, status, conflict, dismissConflict }: DraftEditor, written: QuestionInWriting | null): KeptWords {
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
  // Leaving the page gives them up, so the page asks first.
  useUnsaved('text', kept.size > 0);
  useUnsaved('new question', written !== null && written.label.trim() !== '');
  useUnsaved('last edit', status?.kind === 'failed' || conflict !== null);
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
