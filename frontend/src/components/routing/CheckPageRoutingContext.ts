/**
 * What a form screen can add to the check page of a `paged` view: a block above the list of answers, the words
 * on the Send button, and a reason Send waits. The paged layout reads it; a screen provides it only when the
 * definition's answers route the request (`routingConfirmation: 'none'`). Absent: the check page is exactly as before.
 *
 * `AnswerChecksContext` carries the "Check these answers" part (C2, ARCH-ai-assistance 2.2): which checks the
 * requester has kept. Absent: no check is shown and none holds Send.
 */
import { createContext, type ComponentType } from 'react';
import type { Definition } from '@intake/shared/definitions/types';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { answerChecks, type AnswerCheck } from '@intake/shared/engine/checks/index';

export interface CheckPageRouting {
  /** The block above the answers. `onChange` goes to the question and returns to the check page. */
  Block: ComponentType<{ answers: AnswerMap; onChange: (questionId: string) => void }>;
  /** The Send button's words for these answers; undefined keeps the default. */
  sendLabel: (answers: AnswerMap) => string | undefined;
  /** Why Send waits, other than a missing answer; undefined when nothing waits. */
  holdReason?: ((answers: AnswerMap) => string | undefined) | undefined;
}

export const CheckPageRoutingContext = createContext<CheckPageRouting | null>(null);

/** What the check block needs to know that the answers alone do not say: which checks the person has kept. */
export interface AnswerChecksState {
  questions: Pick<Definition, 'questions'>;
  /** Keys (`checkKey`) of the checks kept. A key whose check has gone (the answer changed) is ignored. */
  kept: ReadonlySet<string>;
  keep: (check: AnswerCheck) => void;
  undo: (check: AnswerCheck) => void;
}

export const AnswerChecksContext = createContext<AnswerChecksState | null>(null);

/** One check, by what it is about: the question and the phrase that raised it (the shape the server takes in `keptChecks`). */
export const checkKey = (c: Pick<AnswerCheck, 'questionId' | 'phrase'>): string => `${c.questionId}\u0000${c.phrase}`;

/** The checks that apply to these answers (at most 3; none for a definition without cues). */
export function checksNow(def: Pick<Definition, 'questions'>, answers: AnswerMap): AnswerCheck[] {
  return answerChecks(def, answers);
}

/** The checks with no answer yet. */
export function openChecks(checks: readonly AnswerCheck[], kept: ReadonlySet<string>): AnswerCheck[] {
  return checks.filter((c) => !kept.has(checkKey(c)));
}

/** "1 check above still needs your answer": the reason Send waits, or undefined when every shown check has an answer. */
export function checksHoldReason(open: number): string | undefined {
  if (open === 0) return undefined;
  return open === 1 ? '1 check above still needs your answer' : `${open} checks above still need your answer`;
}

/** The Send button while checks wait: "Answer 1 check to send". */
export function checksSendLabel(open: number): string | undefined {
  if (open === 0) return undefined;
  return `Answer ${open} ${open === 1 ? 'check' : 'checks'} to send`;
}
