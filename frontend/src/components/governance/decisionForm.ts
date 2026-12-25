/**
 * What the decision form draws, asks for and sends, taken from the request's OWN governance view in its pinned version (never three
 * questions by name). Visibility and "required" come from the shared engine, so a request pinned before D-90 still draws "Approved with
 * conditions" and its conditions box, and can record it.
 */
import { GOVERNANCE_DECISION_QUESTION_ID } from '@intake/shared/api/review';
import { GOVERNANCE_VIEW_ID } from '@intake/shared/definitions/seed/views';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { isAnswered, isRequired, resolveVisibility } from '@intake/shared/engine/answers/index';
import { joinNames } from '../signoff/index.ts';

export type DecisionDefinition = Pick<Definition, 'questions' | 'views'>;
export type DecisionValues = Readonly<Record<string, AnswerValue | undefined>>;

/** The view the "record the decision" step asks to be complete; the seed's governance view when the workflow names none. */
export function governanceViewId(definition: Pick<Definition, 'workflow'>): string {
  const record = definition.workflow.transitions.find((t) => t.id === 'recordDecision');
  const needed = record?.requires.find((r): r is { viewComplete: string } => 'viewComplete' in r);
  return needed?.viewComplete ?? GOVERNANCE_VIEW_ID;
}

/** The questions of the view in its own order, as the definition holds them. */
export function viewQuestions(definition: DecisionDefinition, viewId: string): Question[] {
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  return (definition.views.find((v) => v.id === viewId)?.questionIds ?? []).flatMap((id) => {
    const q = byId.get(id);
    return q ? [q] : [];
  });
}

/** The question that states the decision: the one the definition marks, or the standard one where a type has not marked it. */
export const isOutcome = (q: Question): boolean => q.decisionOutcome === true || q.id === GOVERNANCE_DECISION_QUESTION_ID;

const present = (values: DecisionValues): Record<string, AnswerValue> => Object.fromEntries(Object.entries(values).filter((e): e is [string, AnswerValue] => e[1] !== undefined));

/** The questions that are drawn now: those of the view whose own condition holds for the choices made so far. */
export function shownQuestions(definition: DecisionDefinition, viewId: string, values: DecisionValues): Question[] {
  const { visible } = resolveVisibility(definition, present(values));
  return viewQuestions(definition, viewId).filter((q) => visible.has(q.id));
}

/** Drawn, required (by the engine's rule, given what is chosen) and not answered. */
export function missingQuestions(definition: DecisionDefinition, viewId: string, values: DecisionValues): Question[] {
  const { answers } = resolveVisibility(definition, present(values));
  return shownQuestions(definition, viewId, values).filter((q) => isRequired(q, answers) && !isAnswered(answers[q.id]));
}

/**
 * What is sent: answered questions that are drawn. A question hidden by a later choice sends nothing, whatever it held before. A drawn
 * question that is empty in the form but has a saved answer (`saved`, as the server holds it) is sent as `null`, so the old answer does not
 * stay with the new decision.
 */
export function answersToSend(definition: DecisionDefinition, viewId: string, values: DecisionValues, saved: DecisionValues = {}): Record<string, AnswerValue | null> {
  const { answers } = resolveVisibility(definition, present(values));
  return Object.fromEntries(
    shownQuestions(definition, viewId, values).flatMap((q): [string, AnswerValue | null][] => {
      if (isAnswered(answers[q.id])) return [[q.id, answers[q.id] as AnswerValue]];
      return isAnswered(saved[q.id]) ? [[q.id, null]] : [];
    }),
  );
}

/** Why the button cannot be used: the outcome first, otherwise the questions by name. Null when nothing is missing. */
export function missingSentence(missing: readonly Question[]): string | null {
  if (missing.length === 0) return null;
  if (missing.some(isOutcome)) return 'Choose what was decided.';
  return `Still to answer: ${joinNames(missing.map((q) => q.label))}`;
}
