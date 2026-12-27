/**
 * Text being typed in the definition editor must never vanish because the saved value moved under it. The editor
 * (`useDraftEditor`) offers this small contract through context; the text boxes (`controls.tsx`, `ContactFields`)
 * use it: a box notes what the draft looked like when typing began, and sends its text judged against that, so a
 * change by someone else in between is a normal conflict, not a silent overwrite.
 */
import { createContext, useContext } from 'react';
import type { DraftView } from '@intake/shared/api/admin';

let moments = 0;
/** The next moment of this page. Typing and the person's choices take one each, so it is known which came first. */
export const moment = (): number => (moments += 1);

/** What the screen showed: the draft revision and each item's revision. */
export interface ScreenVersion {
  rev: number;
  revs: DraftView['entityRevs'];
  /** Which draft it was (`Origin.n`). */
  draft?: number;
}

export interface TypingApi {
  /** The version on screen now. A box takes one when typing begins. */
  snapshot: () => ScreenVersion;
  /** Run `send` calls made inside `run` against `version` (what the person started from). */
  withSeen: <T>(version: ScreenVersion, run: () => T) => T;
  /** Run `run` (which sends) and wait for the answer: the server's reason when it refused, or null. The box then says it, and not the page. */
  follow?: (run: () => void) => Promise<string | null>;
  /** A box says it keeps typed words that differ from a newer saved value (so the notice stays true). */
  keep: (id: string, on: boolean) => void;
  /** The moment the person last chose to replace what is shown (discard, "See theirs", "Keep theirs"): words typed before it give way, words typed since stay. Inside an item's form (`KeptItem`) it is that item's own. */
  resets: number;
  /** The same for one item, by entity key: "See theirs" replaces the item of the conflict and no other. */
  resetsOf?: (item: string) => number;
}

const NONE: TypingApi = { snapshot: () => ({ rev: 0, revs: {} }), withSeen: (_, run) => run(), keep: () => undefined, resets: 0 };

export const TypingContext = createContext<TypingApi>(NONE);
export const useTypingApi = (): TypingApi => useContext(TypingContext);
