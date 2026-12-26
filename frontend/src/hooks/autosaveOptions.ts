/** What `useAutosave` is given, and the waits it uses. */
import type { AnswerValue, Definition, QuestionId } from '@intake/shared/definitions/types';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { createContext } from 'react';

export interface AutosaveOptions {
  submissionId: string;
  viewId: string;
  /** The questions the answers are checked against (a follow-up question may be added to it). */
  definition: Pick<Definition, 'questions'>;
  initialAnswers: AnswerMap;
  initialVersion: number;
  /**
   * The form (viewId) a question belongs to, when the page saves more than one form (the reply page: the question asked again in `round1`,
   * the reply and follow-ups in `infoResponse`). Returns undefined for a question of `viewId`. Each save names one form; saves go one after
   * another, each with the version the last one returned. Without it every question is saved under `viewId`.
   */
  viewIdOf?: (id: QuestionId) => string | undefined;
  /** Quiet time before a typed change is sent. */
  debounceMs?: number;
  /** One entry per automatic retry; its length is the "of N" in the status. */
  retryDelaysMs?: readonly number[];
  /** The longest an unsaved change waits while the person keeps typing. */
  maxWaitMs?: number;
  /**
   * Reads the request again (the answers and version the server holds now). Used after a stale-version conflict to show
   * answers this page did not send. Optional: without it, only the questions this page sent are known.
   */
  readCurrent?: () => Promise<
    | {
        answers: Record<QuestionId, AnswerValue | undefined>;
        version: number;
        /** The question that is open now. */
        askedAt?: string | undefined;
        /** Gives what was read to the page: called when another question is open than `askedAt`, or none. */
        show?: () => void;
      }
    | undefined
  >;
  /**
   * The `at` of the question the page was opened for. Every save names it. Once another question is open, or none, nothing more is saved from here:
   * what is typed was written for the first one.
   */
  askedAt?: string | undefined;
}

export const DEFAULT_DEBOUNCE_MS = 1000;
export const DEFAULT_MAX_WAIT_MS = 5000;
export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000, 16000];

/** The waits autosave uses. A test provides short ones; the app uses the defaults. */
export const AutosaveTimingContext = createContext<{ debounceMs: number; retryDelaysMs: readonly number[]; maxWaitMs?: number }>({
  debounceMs: DEFAULT_DEBOUNCE_MS,
  retryDelaysMs: DEFAULT_RETRY_DELAYS_MS,
  maxWaitMs: DEFAULT_MAX_WAIT_MS,
});
