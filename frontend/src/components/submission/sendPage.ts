/** What `useSend` and the page around it (`FormReadAgain`) share: whether the form is held, whether it was sent, and a new question that came meanwhile. */
import { createContext } from 'react';

/** Somebody asked something new while the page was open: who, and whether the answers to the question before were sent. */
export interface AskedAgain {
  who: string;
  sent: boolean;
}

export interface SendPage {
  /** From the press of Send until it is known what happened nothing on the page can be changed. */
  setHeld: (held: boolean) => void;
  /** The request was sent: leaving is then never held back. */
  markSent: () => void;
  wasSent: () => boolean;
  asked: AskedAgain | null;
  setAsked: (asked: AskedAgain | null) => void;
  /** Draws the form anew, for the new question. */
  startAgain: () => void;
}

export const SendPageContext = createContext<SendPage | null>(null);
