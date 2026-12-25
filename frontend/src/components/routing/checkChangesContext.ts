/**
 * What the check page shares while answers are changed in place (S27). `CheckChangesProvider` fills it; without it (every definition
 * whose answers do not route the request, and any page that has not put the provider in) the check page is exactly as before.
 */
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { createContext, useContext, type ReactNode } from 'react';
import type { ErrorItem } from '../renderer/types.ts';
import type { WhereItGoes, WhereRow } from './checkChange.ts';

export interface LastChange {
  questionId: QuestionId;
  /** "Now also Legal." Empty while a question it opened leaves nothing to say yet. */
  words: string;
  /** Undo was pressed: the words say what is back, and there is nothing more to undo. */
  undone: boolean;
}

export interface CheckChanges {
  // ── For the page and the send bar ──
  /** The IT domains the request goes to, each with the answers that decided it. */
  rows: readonly WhereRow[];
  where: WhereItGoes;
  /** The number for the button; undefined while a missing answer leaves a domain undecided. */
  domainCount: number | undefined;
  /** Questions a change opened here that Send still waits for. They are also in the form's own `missing`. */
  unanswered: readonly ErrorItem[];
  last: LastChange | undefined;
  /** Changes an answer. The page saves it: this only calls the page's `onChange`. */
  change: (id: QuestionId, value: AnswerValue | undefined) => void;
  /** Puts back the answer before the last change, and every follow-up answer given since. */
  undo: () => void;
  /** Puts the cursor in the question if it stands open on this page; false when it does not (go to its step instead). */
  focusInPlace: (id: QuestionId) => boolean;

  // ── For the parts in this folder ──
  editing: { key: string; questionId: QuestionId } | undefined;
  canChange: (id: QuestionId) => boolean;
  /** Opens the answer at `key`, or closes it if it is open. */
  toggle: (key: string, id: QuestionId) => void;
  /** Closes the open answer and puts focus back on what opened it, or on the heading when that has gone. */
  done: () => void;
  /** Closes without moving focus. */
  close: () => void;
  /** Forgets the last change (the person left the check page). */
  reset: () => void;
  /** Questions opened by the answer that is open now: shown under it. */
  openedHere: readonly QuestionId[];
  /** Questions opened earlier and left without an answer: shown at the top. */
  left: readonly QuestionId[];
  /** Questions whose answer already stands under a domain, so the other answers leave them out. */
  shown: ReadonlySet<QuestionId>;
  renderQuestion: (id: QuestionId) => ReactNode;
  /** The heading "Where it goes": set by the section, read when focus must go there. */
  setHeading: (el: HTMLHeadingElement | null) => void;
  heading: () => HTMLHeadingElement | null;
}

export const CheckChangesContext = createContext<CheckChanges | null>(null);

/** The changes on the check page, or null where answers are not changed in place. */
export const useCheckChanges = (): CheckChanges | null => useContext(CheckChangesContext);

/** The key of an answer that stands under a domain, and of one that stands in a check. */
export const domainKey = (domain: string, id: QuestionId): string => `domain:${domain}:${id}`;
export const checkPlaceKey = (check: string): string => `check:${check}`;
