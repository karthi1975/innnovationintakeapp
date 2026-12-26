import type { ErrorItem } from '../renderer/types.ts';
import { cloneElement, isValidElement, type ReactNode } from 'react';

const HERE = 'Answer this question to continue.';

/** A drawn question that has no answer yet: at the question itself its name is already there, so the sentence does not repeat it. */
export function answerHere(drawn: ReactNode, questionId: string, missing: readonly ErrorItem[]): ReactNode {
  const blank = missing.find((m) => m.questionId === questionId && m.reason === 'unanswered');
  return blank && isValidElement<{ error?: string }>(drawn) && drawn.props.error === blank.message ? cloneElement(drawn, { error: HERE }) : drawn;
}
