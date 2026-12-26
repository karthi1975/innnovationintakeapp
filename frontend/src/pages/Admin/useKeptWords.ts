/** The words of the editor page that are not saved yet, and when the page itself lets them go: on discard, and for the item whose colleague's version the person takes. */
import { useCallback, useMemo } from 'react';
import { useKeptStore, type KeptStore } from '../../components/admin/keptWords.ts';
import type { QuestionInWriting } from '../../components/admin/NewQuestion.tsx';
import { useUnsaved } from '../../components/layout/unsaved/index.ts';
import { outlineOf, rowsOf } from '../../components/admin/outlineModel.ts';
import type { DraftEditor } from '../../components/admin/draftEditor.ts';

export interface KeptWords {
  store: KeptStore;
  /** The items with such words, by entity key. */
  items: ReadonlySet<string>;
  /** What a discard takes besides the changes: how many items have edits that are not saved, and whether a new question is written. */
  lost: { notSaved: number; newQuestion: boolean };
}

export function useKeptWords({ definition, status, conflict, itemsHeld, typing }: DraftEditor, written: QuestionInWriting | null): KeptWords {
  const replacedAt = useCallback((item: string): number => typing.resetsOf?.(item) ?? typing.resets, [typing]);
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
  const { store, kept } = useKeptStore(all, replacedAt);
  // Leaving the page gives them up, so the page asks first.
  useUnsaved('text', kept.size > 0);
  const newQuestion = written !== null && written.label.trim() !== '';
  useUnsaved('new question', newQuestion);
  useUnsaved('last edit', status?.kind === 'failed' || conflict !== null);
  return {
    store,
    items: kept,
    lost: { notSaved: new Set([...kept, ...itemsHeld]).size, newQuestion },
  };
}
