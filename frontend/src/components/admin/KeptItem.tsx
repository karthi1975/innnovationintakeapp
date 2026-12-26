/** KeptItem: the place of one item's fields, so the words they cannot save yet are kept for that item (`keptWords.ts`). Give it the item as its key. */
import type { ReactNode } from 'react';
import { KeptContext, useKeptPlace, type KeptStore } from './keptWords.ts';

export function KeptItem({ store, item, replaced, children }: { store: KeptStore; item: string; replaced: string | null; children: ReactNode }) {
  return <KeptContext.Provider value={useKeptPlace(store, item, replaced)}>{children}</KeptContext.Provider>;
}
