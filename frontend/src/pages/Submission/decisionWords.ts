/** The recorded decision as words: the outcome and the body by their labels, and the date as the day it was written (never moved by a time zone). */
import type { SubmitterView } from '@intake/shared/policy/project';
import { decisionText } from '../../components/submission/format.ts';

export interface DecisionWords {
  outcome?: string | undefined;
  body?: string | undefined;
  on?: string | undefined;
}

export const OUTCOME_ID = 'gov.decision';
export const BODY_ID = 'gov.body';
export const DATE_ID = 'gov.date';

/** Only a request that is decided has one: after a reopen the old decision is not shown. */
export function decisionWords(view: Pick<SubmitterView, 'decision' | 'stage'>): DecisionWords | undefined {
  if (view.stage.id !== 'decided' || view.decision === undefined) return undefined;
  const say = (id: string): string | undefined => {
    const value = view.decision?.answers[id];
    const field = view.decision?.fields.find((f) => f.id === id);
    const words = value === undefined ? '' : decisionText(value, field?.options);
    return words === '' ? undefined : words;
  };
  const date = view.decision.answers[DATE_ID];
  return { outcome: say(OUTCOME_ID), body: say(BODY_ID), on: typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined };
}
