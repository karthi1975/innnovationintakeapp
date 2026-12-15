/**
 * What a form screen can add to the check page of a `paged` view: a block above the list of answers and the words
 * on the Send button. The paged layout reads it; a screen provides it only when the definition's answers route the
 * request (`routingConfirmation: 'none'`). Absent: the check page is exactly as before.
 */
import { createContext, type ComponentType } from 'react';
import type { AnswerMap } from '@intake/shared/engine/answers/types';

export interface CheckPageRouting {
  /** The block above the answers. `onChange` goes to the question and returns to the check page. */
  Block: ComponentType<{ answers: AnswerMap; onChange: (questionId: string) => void }>;
  /** The Send button's words for these answers; undefined keeps the default. */
  sendLabel: (answers: AnswerMap) => string | undefined;
}

export const CheckPageRoutingContext = createContext<CheckPageRouting | null>(null);
