// Types for the answers engine (ARCH "Answers", "Carry-forward", "Request-scoped follow-up questions").
import type { AnswerValue, OptionId, QuestionId } from '../../definitions/types.ts';

/** A stored answer map. Hidden answers stay in it; `effectiveAnswers` filters them. */
export type AnswerMap = Readonly<Record<QuestionId, AnswerValue | undefined>>;

/** Result of checking one value. `message` is plain language and says what to do. */
export type ValidationResult = { ok: true } | { ok: false; message: string };

/** The part of a question the shape validator reads (a definition `Question` satisfies it). */
export interface ValidatableQuestion {
  label: string;
  type: string;
  options?: readonly { id: OptionId; label: string; allowsOtherText?: boolean }[] | undefined;
  constraints?: { min?: number | undefined; max?: number | undefined; maxLength?: number | undefined; unit?: string | undefined; maxRows?: number | undefined } | undefined;
  /** table only. */
  columns?: readonly { id: string; label: string; type: string; maxLength?: number | undefined }[] | undefined;
}

/** Follow-up answer meaning "I can't answer this" (counts as answered). */
export interface CannotAnswer {
  cannotAnswer: true;
}

export type FollowUpType = 'longText' | 'yesNo' | 'singleChoice';

/** A request-scoped follow-up question as stored on the submission (id 'fu.<ulid>'). */
export interface FollowUpQuestion {
  id: string;
  label: string;
  type: FollowUpType;
  options?: readonly { id: OptionId; label: string }[] | undefined;
}

/** What `answerMeta[q]` must provide to the carry-forward engine. */
export interface CarryAnswerMeta {
  source?: string;
  /** The source question's value when the person confirmed the carried value. */
  carriedFrom?: AnswerValue | undefined;
  /** `describeFrom` carries only: the description text that was carried when the person confirmed. */
  carriedDescribeFrom?: string | undefined;
}
export type AnswerMetaMap = Readonly<Record<QuestionId, CarryAnswerMeta | undefined>>;

export type CarriedStatus =
  /** Suggestion only: not an answer, not used for routing. */
  | 'suggested'
  /** Confirmed and the source has not changed. */
  | 'confirmed'
  /** Confirmed, but the source answer changed (or went away) afterwards. */
  | 'sourceChanged';

export interface CarriedValue {
  targetId: QuestionId;
  sourceId: QuestionId;
  status: CarriedStatus;
  /** Current suggestion computed from the source; undefined when the mapping yields nothing. */
  suggested?: AnswerValue | undefined;
  /** Plain-language note for the UI. */
  note: string;
}

export interface MissingItem {
  questionId: QuestionId;
  label: string;
  reason: 'unanswered' | 'invalid';
  message: string;
  /** The problem is with an answer already chosen, so it is said beside the field without waiting for Continue. */
  immediate?: true;
}
export interface ViewCompleteness {
  complete: boolean;
  missing: MissingItem[];
}
