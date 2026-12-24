import type { AnswerValue, Definition, Question, QuestionId, Section, View } from '@intake/shared/definitions/types';
import type { ReactNode } from 'react';

/** The part of a definition the renderer reads. */
export type FormDefinition = Pick<Definition, 'sections' | 'questions' | 'views'>;

/** Per-question state the caller knows and the renderer only displays. */
export interface QuestionMeta {
  /** An AI suggestion exists. It is NOT an answer; the renderer never writes it. */
  suggestion?: { text: string };
  /** Carry-forward state (`carriedValues` from shared/ computes it). */
  carried?: { status: 'suggested' | 'confirmed' | 'sourceChanged'; note: string; suggested?: AnswerValue | undefined };
  /** Shown as text, not as a disabled input. */
  readOnly?: { reason: string };
  /** How the current answer began: an AI suggestion kept as it was (`ai`), one the person changed (`aiEdited`), or carried forward. */
  origin?: 'ai' | 'aiEdited' | 'carried';
  /** The server's own words for that origin ("Suggested by AI, accepted by you"). Shown when present. */
  originLabel?: string | undefined;
}

export interface ErrorItem {
  questionId: QuestionId;
  label: string;
  message: string;
  /** Why the answer holds Send back: nothing was entered, or what was entered is not valid. Left out when not known. */
  reason?: 'unanswered' | 'invalid' | undefined;
}

export interface CheckRow {
  questionId: QuestionId;
  label: string;
  /** "Not answered" when blank. */
  display: string;
  answered: boolean;
  /** e.g. "Carried from your earlier answer". */
  note?: string | undefined;
  /** An AI suggestion for this question is waiting for the person's decision. */
  suggestionPending?: boolean | undefined;
  /** A suggestion exists for this question, whether or not it is answered. */
  hasSuggestion?: boolean | undefined;
}

/** An earlier answer shown instead of being asked again, with where it came from. */
export interface ContextRow {
  questionId: QuestionId;
  label: string;
  display: string;
  /** e.g. `Answered earlier, in "About the idea"`. */
  source: string;
}

export interface SectionStatus {
  answered: number;
  total: number;
  requiredMissing: number;
}

/** A save found someone else's newer answer. Shown as the "Keep theirs / Keep mine" dialog. */
export interface FormConflict {
  theirs: AnswerValue | undefined;
  mine: AnswerValue | undefined;
}

/** Everything a layout needs from the renderer. Layouts never touch answers or the definition. */
export interface LayoutContext {
  view: View;
  /** The view's questions that are visible now, in order. */
  questions: readonly Question[];
  sections: readonly Section[];
  phiWarning: boolean;
  renderQuestion: (q: Question) => ReactNode;
  /** Marks the questions as attempted (required-ness now shows) and returns their errors. */
  attempt: (ids: readonly QuestionId[]) => ErrorItem[];
  /** The errors showing now for these questions. */
  errorsFor: (ids: readonly QuestionId[]) => ErrorItem[];
  /** Required-but-blank and invalid answers across the whole view. */
  missing: () => ErrorItem[];
  statusOf: (ids: readonly QuestionId[]) => SectionStatus;
  focusQuestion: (id: QuestionId) => void;
  checkRows: readonly CheckRow[];
  /** The answers of the questions that are visible now (hidden answers left out), for what a screen adds to the check page. */
  answers: Readonly<Record<QuestionId, AnswerValue | undefined>>;
  /** Earlier answers (view.contextViewIds) as read-only rows. */
  contextRows: readonly CheckRow[];
  /** The live region for reveals and kept answers. Render it once, where the person is looking. */
  notice: ReactNode;
  clearNotice: () => void;
  onSubmit?: (() => void) | undefined;
  submitLabel?: string | undefined;
  onSaveForLater?: (() => void) | undefined;
  onPageChange?: ((index: number) => void) | undefined;
  initialPage?: number | undefined;
  /** `sectioned`: the questions alone. Another screen supplies the outline, the actions and the patient-details reminder. */
  embedded?: boolean | undefined;
  /** The form speaks once (domain review desk): the first section title is not drawn, no section intros. Off: as always. */
  plain?: boolean | undefined;
  /** `paged`: the page shown, when the caller owns it (the step in the address). Without it the layout keeps its own. */
  page?: number | undefined;
  /** `paged`: runs after this page validates and before moving on; `false` keeps the person here. */
  beforeContinue?: ((questionIds: readonly QuestionId[]) => Promise<boolean>) | undefined;
}
