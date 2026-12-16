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
import { presentChecks, type AiCheckItem, type AnswerCheck, type PresentedCheck } from '@intake/shared/engine/checks/index';

export interface CheckPageRouting {
  /** The block above the answers. `onChange` goes to the question and returns to the check page. */
  Block: ComponentType<{ answers: AnswerMap; onChange: (questionId: string) => void }>;
  /** The Send button's words for these answers; undefined keeps the default. */
  sendLabel: (answers: AnswerMap) => string | undefined;
  /** Why Send waits, other than a missing answer; undefined when nothing waits. */
  holdReason?: ((answers: AnswerMap) => string | undefined) | undefined;
}

export const CheckPageRoutingContext = createContext<CheckPageRouting | null>(null);

/** The AI read of the description, as the page sees it (C2, IR-A16). Send is never held by `running` or `failed`. */
export interface AiChecksView {
  items: readonly AiCheckItem[];
  /** A read is under way: a quiet line says a second check is running. */
  running: boolean;
  /** The read failed: a quiet line says the word checks still ran. */
  failed: boolean;
  /** Asks for a read of the description with this hash (the block calls it when the description it shows changes). */
  ensure: (hash: string) => void;
}

/** What the check block needs to know that the answers alone do not say: which checks the person has kept. */
export interface AnswerChecksState {
  /** Absent: no AI layer (the word checks only). */
  ai?: AiChecksView | undefined;
  questions: Pick<Definition, 'questions'>;
  /** Keys (`checkKey`) of the checks kept. A key whose check has gone (the answer changed) is ignored. */
  kept: ReadonlySet<string>;
  keep: (check: AnswerCheck) => void;
  undo: (check: AnswerCheck) => void;
}

export const AnswerChecksContext = createContext<AnswerChecksState | null>(null);

/** One check, by what it is about: the question and the phrase that raised it (the shape the server takes in `keptChecks`). */
export const checkKey = (c: Pick<AnswerCheck, 'questionId' | 'phrase'>): string => `${c.questionId}\u0000${c.phrase}`;

/** The checks that apply to these answers: the word checks, then AI checks that still stand (at most 3 in all). */
export function checksNow(def: Pick<Definition, 'questions'>, answers: AnswerMap, ai: readonly AiCheckItem[] = []): PresentedCheck[] {
  return presentChecks(def, answers, ai);
}

/** The checks with no answer yet. */
export function openChecks<T extends Pick<AnswerCheck, 'questionId' | 'phrase'>>(checks: readonly T[], kept: ReadonlySet<string>): T[] {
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
