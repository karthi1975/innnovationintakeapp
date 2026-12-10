import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import type { ComponentType } from 'react';

/** What every field control receives. Controls are controlled: they hold no answer of their own. */
export interface FieldControlProps {
  question: Question;
  /** The stored answer, or undefined when unanswered ("No" is an answer, blank is not). */
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue | undefined) => void;
  onBlur?: (() => void) | undefined;
  required: boolean;
  /** Inline error text (already plain language). */
  error?: string | undefined;
  /** The patient-details warning flag (O-5). */
  phiWarning: boolean;
  /** Text markers (suggested, carried, edited) that join the field's accessible description. */
  status?: React.ReactNode | undefined;
  /** Id for the whole question, the target of an error-summary link. */
  anchorId?: string | undefined;
}

/** One entry per `FIELD_TYPES` member: exactly one control, and how its value reads as text. */
export interface FieldRegistryEntry {
  Control: ComponentType<FieldControlProps>;
  /** Plain-text reading of an answer, for check-your-answers, read-only views and the conflict dialog. */
  format: (question: Question, value: AnswerValue) => string;
}
