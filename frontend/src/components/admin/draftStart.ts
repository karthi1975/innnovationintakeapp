/**
 * A draft can begin anew while the page is open: a colleague discards it, or its data is loaded again and the revisions start over. The server says how
 * each draft began (`draft.start`). When another one is taken, the person is told once, and what waits is put on it: the next press sends it.
 */
import type { DraftView } from '@intake/shared/api/admin';
import { applyEdit } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import { isGone, type Held } from './waiting.ts';

export type Start = DraftView['start'];

/** The draft the page is on. */
export interface Origin {
  start: Start;
  /** Counts the drafts the person was told of. An edit made on an earlier one is not sent before they know. */
  n: number;
  /** The revision at which this one was taken. */
  rev: number;
  /** The server refused an edit because the draft is another one, and that one has not been read yet. */
  unread: boolean;
}

/** Whether `next` is a draft that began after the known one. (An answer that comes late can still be of the one before.) A server that does not tell: no. */
export const isLater = (known: Start, next: Start): boolean => !!next && next.id !== known?.id && (!known || next.at >= known.at);

export const goneFrom = (definition: Definition, h: Held): boolean => {
  const now = applyEdit(definition, h.edit);
  return !now.ok && isGone(h.edit, now.code);
};

/** What waits, put on the draft that was just taken: it is the version the person is told of. */
export const putOn = ({ rev, start }: Origin, definition: Definition, held: readonly Held[], self: string | undefined): Held[] =>
  held.map((h) => ({
    ...h,
    base: rev,
    ...(h.kind === 'conflict'
      ? { message: startWords(start, self), currentRevision: rev, theirsShown: true, again: false, gone: goneFrom(definition, h), news: 'draft' as const }
      : {}),
  }));

/** A discard of the person's own comes here only when the numbers started over as well, and that is the news. */
export const startWords = (start: Start, self: string | undefined): string =>
  `${start?.reason === 'discarded' && start.by !== self ? `${start.by} discarded the draft.` : 'The form was loaded again.'} You see the draft as it is now.`;
