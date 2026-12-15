// The instrument library (ARCH-door-requirements §4, ADR-D11). Nothing here is part of published version 1: an Admin
// imports an item into a draft, then decides the settings and publishes.
import { applyEdit } from '../edits.ts';
import type { DefinitionEdit } from '../edits.ts';
import type { Definition } from '../types.ts';
import type { LibraryItem } from './common.ts';
import { DOOR_PROFILES } from './profiles.ts';
import { DOOR_SHARED } from './shared.ts';
import { EDW_INTAKE } from './edw.ts';
import { LBC_DOCUMENT, LBC_FIELDS } from './lbc.ts';
import { REQUIRED_DOCUMENTS } from './documents.ts';
import { SECURITY_IRQ } from './irq.ts';
import { SECURITY_IRQ_QUESTIONS } from './irqQuestions.ts';

export type { LibraryItem } from './common.ts';

export const LIBRARY_ITEMS: readonly LibraryItem[] = [DOOR_SHARED, EDW_INTAKE, LBC_FIELDS, LBC_DOCUMENT, REQUIRED_DOCUMENTS, SECURITY_IRQ, SECURITY_IRQ_QUESTIONS, DOOR_PROFILES];

export const getLibraryItem = (id: string): LibraryItem | undefined => LIBRARY_ITEMS.find((i) => i.id === id);

/** The item and everything it requires, requirements first, each once. Null if an id is unknown. */
export function libraryClosure(id: string): LibraryItem[] | null {
  const out: LibraryItem[] = [];
  const visit = (itemId: string, path: string[]): boolean => {
    const item = getLibraryItem(itemId);
    if (!item || path.includes(itemId)) return false;
    if (out.includes(item)) return true;
    for (const r of item.requires) if (!visit(r, [...path, itemId])) return false;
    out.push(item);
    return true;
  };
  return visit(id, []) ? out : null;
}

/** All edits needed to import the item into a draft that has none of it yet. */
export function libraryEditsFor(id: string): DefinitionEdit[] | null {
  return libraryClosure(id)?.flatMap((i) => i.edits) ?? null;
}

/** Applies the item and what it requires. Stops at the first refusal and says which edit it was. */
export function applyLibraryItem(definition: Definition, id: string): { ok: true; definition: Definition } | { ok: false; message: string } {
  const edits = libraryEditsFor(id);
  if (!edits) return { ok: false, message: `There is no library item "${id}".` };
  let def = definition;
  for (const edit of edits) {
    const r = applyEdit(def, edit);
    if (!r.ok) return { ok: false, message: r.message };
    def = r.definition;
  }
  return { ok: true, definition: def };
}
