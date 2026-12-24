/**
 * The answers of a page as `RequestAnswer`s, for `RequestTextProvider` (ARCH-evidence-desk ADR-E3). One entry for EVERY question the page
 * shows, in reading order, answered or not.
 *
 * `text` is what the page draws (`formatAnswer`, the same call `AppAnswerList` makes), so a range found in it lands on the words on screen.
 * `serverText` is what the server checked quotes against (`formatAnswerText`); the two differ for money, tables and "Yes, describe".
 * `aiExcluded` repeats the server's `mayReachModel` (backend/src/ai/sourceText.ts): people, the sponsor and `aiExcluded` questions are
 * never searched as "another answer", because the AI never read them.
 */
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { formatAnswerText } from '@intake/shared/engine/doors/format';
import { formatAnswer } from '../fields/registry.ts';
import type { RequestAnswer } from './requestText.ts';

/** Field types whose answers the AI is never given (the server's `mayReachModel`). A list, not a branch on the type: the registry owns those. */
const NEVER_READ_BY_AI: ReadonlySet<string> = new Set(['person', 'approvedSponsor']);

export function requestAnswers(questions: readonly Question[], answers: Readonly<Record<string, AnswerValue | undefined>>): RequestAnswer[] {
  return questions.map((q) => {
    const value = answers[q.id];
    const answered = isAnswered(value);
    const entry: RequestAnswer = {
      questionId: q.id,
      label: q.label,
      text: answered ? formatAnswer(q, value as AnswerValue) : '',
      serverText: answered ? formatAnswerText(q, value) : '',
    };
    if (q.aiExcluded === true || NEVER_READ_BY_AI.has(q.type)) entry.aiExcluded = true;
    return entry;
  });
}
