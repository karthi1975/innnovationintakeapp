/**
 * StepText: how words typed in a step survive a "Reload" (the request changed under the person, ARCH-all-screens ADR-S7: typed text stays).
 * A step that fails tells the keeper what was typed (`fail`); the page keeps it across its own restart; the step that opens next takes it
 * back once (`take`). Without a keeper a step behaves as before.
 */
import { createContext, useContext } from 'react';

export interface StepTextKeeper {
  /** A step failed with this text typed in it. */
  fail: (text: string) => void;
  /** The text a step that opens now may start with (once), or nothing. */
  take: () => string | undefined;
}

export const StepTextContext = createContext<StepTextKeeper | null>(null);
export const useStepText = (): StepTextKeeper | null => useContext(StepTextContext);
