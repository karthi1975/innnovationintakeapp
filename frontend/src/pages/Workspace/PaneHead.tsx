/** PaneHead: the top of the work pane, in one fixed order. What was just done comes first (it is a status the person looks for), then the decision, then who asked. */
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { AppDoneNote } from '../../components/common/index.ts';
import { AskedNote } from './AskedNote.tsx';
import { DecisionLine } from './DecisionLine.tsx';

export interface PaneHeadProps {
  /** What was just done; null when nothing was. */
  noteText: string | null | undefined;
  /** A new key makes the note be read out again. */
  noteKey: string | number;
  questions: readonly Question[];
  answers: Record<string, AnswerValue | undefined>;
  /** Show who asked and what (the request is waiting for the requester's reply). */
  askedHere: boolean;
  id: string;
}

export function PaneHead({ noteText, noteKey, questions, answers, askedHere, id }: PaneHeadProps) {
  return (
    <>
      {noteText ? <AppDoneNote key={noteKey} text={noteText} focus /> : null}
      <DecisionLine questions={questions} answers={answers} />
      {askedHere ? <AskedNote id={id} /> : null}
    </>
  );
}
