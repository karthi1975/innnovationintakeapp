/**
 * KeptItem: the place of one item's fields. The words they cannot save yet are kept for that item (`keptWords.ts`), and what the person chose to replace
 * is replaced in that item only (`typing.ts`). Give it the item as its key.
 */
import { useMemo, type ReactNode } from 'react';
import { KeptContext, useKeptPlace, type KeptStore } from './keptWords.ts';
import { TypingContext, useTypingApi } from './typing.ts';

export function KeptItem({ store, item, replaced, children }: { store: KeptStore; item: string; replaced: string | null; children: ReactNode }) {
  const typing = useTypingApi();
  const own = useMemo(() => ({ ...typing, resets: typing.resetsOf?.(item) ?? typing.resets }), [typing, item]);
  return (
    <TypingContext.Provider value={own}>
      <KeptContext.Provider value={useKeptPlace(store, item, replaced)}>{children}</KeptContext.Provider>
    </TypingContext.Provider>
  );
}
