/** What the editor's one door to the draft (`useDraftEditor`) offers, and what its parts share. */
import type { AdminLintResponse, DraftView } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Definition } from '@intake/shared/definitions/types';
import type { SaveStatus } from '../layout/index.ts';
import type { TypingApi } from './typing.ts';
import type { Origin } from './draftStart.ts';
import type { OnWay } from './onWay.ts';
import type { ConflictNews, Held } from './waiting.ts';

/** Who changed the draft, as far as it can be told. */
export interface Moved {
  by: 'me' | 'other' | 'unknown';
  /** This page shows that draft already. */
  here: boolean;
}

export interface EditConflict {
  entity: string;
  /** The server's sentence, naming who changed it. */
  message: string;
  currentRevision: number | undefined;
  /** The change that was not saved. */
  mine: DefinitionEdit;
  /** Later changes to the same item that wait behind it, in the order they were made. */
  also: DefinitionEdit[];
  /** "See theirs" was pressed: the editor now shows their version. */
  theirsShown: boolean;
  /** "Reapply mine" was pressed, and the item had been changed again since the person was told. */
  again: boolean;
  /** The item is not in the draft any more. */
  gone: boolean;
  /** Why it waits, when that is not a colleague's change of the item. */
  news: ConflictNews | null;
}

export interface DraftEditor {
  definition: Definition;
  revision: number;
  entityRevs: DraftView['entityRevs'];
  /** Goes with what is sent, so the server can tell this draft from one that began anew. Empty when the server does not tell. */
  draftId: { draftId?: string | null };
  status: SaveStatus | null;
  /** The server's last checks (it answers with them after each edit). */
  serverLint: AdminLintResponse | null;
  conflict: EditConflict | null;
  /** How many conflicts wait for a choice, the one shown included. */
  conflictsWaiting: number;
  /** The items with an edit that was not kept (it failed, or waits on a conflict), by entity key. */
  itemsHeld: readonly string[];
  /** One polite line about changes made by someone else that are now in view. */
  notice: string | null;
  /** For the text boxes: what they started from, and that typed words are being kept (see `typing.ts`). */
  typing: TypingApi;
  /** Why the last edit was refused, in words (nothing was saved). */
  problem: string | null;
  /** The entity key of the item edited last, for the preview to mark. */
  lastEdited: string | null;
  /** How many edits the person has made since the page opened: it moves with every one. */
  edits: number;
  /** Send one typed edit. Resolves true when the server kept it. */
  send: (edit: DefinitionEdit) => Promise<boolean>;
  retry: () => void;
  /** False when their version could not be read: the change still waits. */
  seeTheirs: () => Promise<boolean>;
  reapplyMine: () => Promise<void>;
  /** Gives up what waits on the first conflict, at once and without reading theirs. */
  dismissConflict: () => void;
  /** "Keep theirs": reads and shows theirs, then gives up what waited when it was pressed. */
  keepTheirs: () => Promise<void>;
  dismissNotice: () => void;
  /** Replace everything with what the server holds: the person discarded the draft, and their unsaved edits with it. */
  adopt: (draft: DraftView) => void;
  /**
   * Take a newer draft (after a publish, an import or a read) and keep what the person has not saved: the edits that wait and the words in the boxes.
   * They are judged against what the person saw, so a colleague's change to the same item is a conflict. `own`: the items this answer changed itself.
   */
  takeNew: (draft: DraftView, own?: readonly string[]) => Promise<void>;
  /** Who moved the draft on from revision `since` to `now` (a refused publish), and whether this page already has that draft. */
  movedBy: (since: number, now: number | undefined) => Promise<Moved>;
  setLintFromServer: (lint: AdminLintResponse) => void;
  /** Resolves when no save is on its way, and no retry or reapply is about to send one. */
  settled: () => Promise<void>;
}

interface Box<T> {
  current: T;
}
/** What the parts of the editor share: what the server confirmed, what waits, and how the screen is told. */
export interface DraftCore {
  typeId: string;
  self: string | undefined;
  rev: Box<number>;
  local: Box<Definition>;
  confirmed: Box<Definition>;
  revs: Box<DraftView['entityRevs']>;
  held: Box<Held[]>;
  pending: Box<number>;
  chain: Box<Promise<unknown>>;
  ownRev: Box<Record<string, number>>;
  retrying: Box<boolean>;
  /** Retries and reapplies at work: they read the draft first, and send after that. */
  answers: Box<Set<Promise<unknown>>>;
  origin: Box<Origin>;
  onWay: OnWay;
  commit: (list: Held[]) => void;
  refresh: (savedAt?: string) => void;
  /** False when the draft is older than the one in hand: nothing is taken. A draft that began anew is taken whatever its number, and is told. */
  take: (draft: DraftView) => boolean;
  /** An edit was kept: the server's answer goes on screen. */
  saved: (draft: DraftView, lint: AdminLintResponse, entity: string, sentBase: number) => void;
  savedAlready: (h: Held, definition: Definition, revs: DraftView['entityRevs']) => boolean;
  setDefinition: (definition: Definition) => void;
  setStatus: (status: SaveStatus | null) => void;
  setProblem: (words: string | null) => void;
  setNotice: (words: string | null) => void;
  /** The boxes of this item show what is saved, but for words typed after `pressed`. */
  replaceWords: (item: string, pressed: number) => void;
}
export type SendAgain = (edit: DefinitionEdit, opts: { replay: true; seq: number; seen: number; again?: boolean }) => Promise<boolean>;

export const idOf = ({ start }: Origin): { draftId?: string | null } => (start === undefined ? {} : { draftId: start?.id ?? null });

/** The notice says what is true: another person's change is in, unless a box the person is typing in keeps their words. */
export function noticeWords(raw: string | { who: string; n: number } | null, typing: boolean): string | null {
  if (typeof raw === 'string' || raw === null) return raw;
  const included = typing ? 'In the box you are typing in, your words are kept until you leave it.' : `${raw.n === 1 ? 'It is' : 'They are'} included now.`;
  return `${raw.who} also changed ${raw.n === 1 ? 'another item' : `${raw.n} other items`} while you were working. ${included}`;
}

export const clock = (): string => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
