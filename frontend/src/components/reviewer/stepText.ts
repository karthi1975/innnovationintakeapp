/**
 * StepText: how words typed in a step survive a "Reload" (the request changed under the person, ARCH-all-screens ADR-S7: typed text stays).
 * A step that fails tells the keeper what was typed and which step it was (`fail`, with the step's `keepKey`); the page keeps it across its own restart; only the step with the same key takes it
 * back, once (`take`): words meant for one reader or one domain never land in another step's box. Without a keeper a step behaves as before.
 */
import { createContext, useContext } from 'react';

export interface StepTextKeeper {
  /** A step failed with this text typed in it. */
  fail: (text: string, key: string) => void;
  /** The text a step that opens now may start with (once), or nothing. */
  take: (key: string) => string | undefined;
}

export const StepTextContext = createContext<StepTextKeeper | null>(null);
export const useStepText = (): StepTextKeeper | null => useContext(StepTextContext);
