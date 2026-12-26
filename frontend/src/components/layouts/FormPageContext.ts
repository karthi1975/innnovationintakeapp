/**
 * What the page around a form with named parts gives to `PartsLayout`, so the layout can draw the whole page: its heading is the name of the
 * part, and what belongs to the request stands around it. `SubmissionForm` provides it. Absent (a preview): only the list, the part and the
 * buttons are drawn, because the page around a preview has a heading of its own.
 */
import { createContext, type ReactNode } from 'react';

export interface FormPage {
  /** The request's title, on the small line under the heading. */
  requestTitle: string;
  /** Beside that line: the state of the request. */
  badge: ReactNode;
  /** The save status in words. */
  status: ReactNode;
  /** Problems with saving and the like, above the part. */
  problems: ReactNode;
  /** A block that stays above the questions. */
  intro: ReactNode;
  /** What follows the questions, before the buttons (the files). */
  after: ReactNode;
  /** What Send says when it did not go through. */
  sendNotice: ReactNode;
  /** Automatic saving has stopped with words not saved. */
  saveFailed: boolean;
  /** Tries the save again. */
  retrySave: () => void;
  /** Saves, then leaves. Resolves `false` when it could not save: the person is still here. */
  finishLater: () => Promise<boolean>;
}

export const FormPageContext = createContext<FormPage | null>(null);
