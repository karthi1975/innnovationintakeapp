// Branded table items (ARCH ADR-3, ADR-15). A mapper cannot return an item without giving every
// index of its kind: omit one and the call does not compile. A sparse index is given as `null`
// when the item should not be in it, never left out.
import type { TableItem } from '../ItemTable.ts';

declare const MAPPED: unique symbol;

/** An item built by a mapper, with all of its kind's index keys decided. Only `brand` makes one. */
export type MappedItem<K extends ItemKind> = TableItem & { readonly [MAPPED]: K };

export interface IndexKey {
  pk: string;
  sk: string;
}

/** Index keys each kind of item must decide. `null` = not in this (sparse) index. */
export interface IndexSpecs {
  catalog: Record<never, never>;
  definitionDraft: { gsi5: IndexKey | null };
  publishedDefinition: Record<never, never>;
  definitionEvent: Record<never, never>;
  submissionRoot: { gsi1: IndexKey; gsi2: IndexKey; gsi5: IndexKey | null };
  domainReview: { gsi3: IndexKey; gsi5: IndexKey | null };
  historyEvent: { gsi4: IndexKey };
  misrouteFlag: { gsi5: IndexKey | null };
  referencePointer: Record<never, never>;
  aiJob: Record<never, never>;
  aiLock: Record<never, never>;
  aiSuggestion: Record<never, never>;
  doorAnswers: Record<never, never>;
  doorRequirement: Record<never, never>;
  documentSnapshot: Record<never, never>;
  attachment: Record<never, never>;
}

export type ItemKind = keyof IndexSpecs;

const INDEX_ATTRIBUTES = ['gsi1', 'gsi2', 'gsi3', 'gsi4', 'gsi5'] as const;

/** Writes the table keys and every decided GSI key onto the item. */
export function brand<K extends ItemKind>(kind: K, base: TableItem, index: IndexSpecs[K]): MappedItem<K> {
  const item: TableItem = { ...base, entity: kind };
  const given: Partial<Record<(typeof INDEX_ATTRIBUTES)[number], IndexKey | null>> = index;
  for (const name of INDEX_ATTRIBUTES) {
    const key = given[name];
    if (key) {
      item[`${name}pk`] = key.pk;
      item[`${name}sk`] = key.sk;
    }
  }
  return item as MappedItem<K>;
}
