/** The changes a person made that the server has not kept, and how a new change joins one that waits on a conflict. */
import { entityKeyOf, type DefinitionEdit, type EditFailureCode } from '@intake/shared/definitions/edits';
import { mergeEdits } from './mergeEdits.ts';

/** The draft began anew (`draft`); it did, and is not read yet (`unread`); or the server refused the edit itself (`refused`). */
export type ConflictNews = 'draft' | 'unread' | 'refused';

/**
 * An edit the server has not kept. `failed`: it could not be reached, so "Try again" replays it. `conflict`: someone
 * else changed the item, or it no longer applies; it waits for the person to choose. Kept in the order the edits
 * were made, until it is saved, replaced by a newer edit of the same item, or the person lets it go.
 */
export interface Held {
  seq: number;
  edit: DefinitionEdit;
  /** What the person saw of this item when making the edit: a newer change by someone else is a conflict. */
  base: number;
  kind: 'failed' | 'conflict';
  message?: string;
  /** For a conflict: the draft's revision when the person was last told what the item is now (by the refusal, or by "See theirs"). A newer change of it is news. */
  currentRevision?: number | undefined;
  /** "Reapply mine" met a change that is newer than what the person was told. */
  again?: boolean;
  /** "Reapply mine" or "See theirs" found that the item is not there any more. */
  gone?: boolean;
  /** Why it waits, when that is not a colleague's change of the item: see `ConflictNews`. */
  news?: ConflictNews;
  theirsShown?: boolean;
  /** "Keep theirs" was pressed while it waited: it goes when theirs has been read. Nothing joins it. */
  givenUp?: boolean;
}

/**
 * A new change to an item whose conflict waits. It joins the waiting change: folded into the last one when they
 * can be folded, otherwise queued behind it. A removal replaces what waits (the words typed into a question that
 * is going away are given up with it), and nothing is queued behind a removal. Returns the new list, or the reason
 * the change cannot wait.
 */
export function joinWaiting(list: readonly Held[], edit: DefinitionEdit, nextSeq: () => number): Held[] | string {
  const key = entityKeyOf(edit);
  const waiting = list.filter((h) => h.kind === 'conflict' && entityKeyOf(h.edit) === key);
  const group = waiting.filter((h) => h.givenUp !== true);
  const first = group[0];
  const last = group[group.length - 1];
  if (!first || !last) {
    const before = waiting[waiting.length - 1];
    return before ? [...list, { ...before, seq: nextSeq(), edit, givenUp: false }] : [...list];
  }
  if (edit.op === 'remove') return [...list.filter((h) => !group.includes(h)), { ...first, edit }];
  if (last.edit.op === 'remove') return 'This is waiting to be removed. Answer that first: Reapply mine, or Keep theirs.';
  const both = mergeEdits(last.edit, edit);
  if (both) return list.map((h) => (h === last ? { ...h, edit: both } : h));
  return [...list, { ...last, seq: nextSeq(), edit }];
}

/** Whether an edit was refused because its item itself is not there. (A page that does not list a question is there.) */
export const isGone = (edit: DefinitionEdit, code: EditFailureCode): boolean => code === 'NOT_FOUND' && !('viewId' in edit);
