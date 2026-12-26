// Effective answers: the set that conditions, routing, AI source text and export read.
import type { AnswerValue, Definition, Literal, Question } from '../../definitions/types.ts';
import { evaluate } from '../condition/index.ts';
import type { AnswerMap } from './types.ts';
import type { SponsorFacts } from './sponsor.ts';

export interface EffectiveOptions {
  facts?: Readonly<Record<string, Literal | undefined>> | undefined;
  /** When given, `viewComplete` also checks each visible approved-sponsor answer against the active list. */
  sponsors?: SponsorFacts | undefined;
}

const hasOwn = (o: object, k: string): boolean => Object.hasOwn(o, k);

/** The order questions are worked out in: the order of the list. Sections and views play no part. The linter reads it from here too. */
export const evaluationOrder = (def: Pick<Definition, 'questions'>): readonly Question[] => def.questions;

/**
 * Visibility of every question, evaluated in definition question order. A condition sees only the
 * effective answers of earlier questions, so a hidden question's answer cannot keep another visible.
 * Returns the visible-question ids and the effective answers (stored answers of visible questions).
 */
export function resolveVisibility(
  def: Pick<Definition, 'questions'>,
  answers: AnswerMap,
  opts: EffectiveOptions = {},
): { visible: Set<string>; answers: Record<string, AnswerValue> } {
  const visible = new Set<string>();
  const effective: Record<string, AnswerValue> = {};
  for (const q of evaluationOrder(def)) {
    const shown = q.visibleWhen === undefined || evaluate(q.visibleWhen, { answers: effective, facts: opts.facts ?? {} }) === true;
    if (!shown) continue;
    visible.add(q.id);
    const v = hasOwn(answers, q.id) ? answers[q.id] : undefined;
    if (v !== undefined && v !== null) effective[q.id] = v;
  }
  return { visible, answers: effective };
}

/** Stored answers minus those of hidden (false or unknown visibility) questions. Storage is not changed. */
export function effectiveAnswers(def: Pick<Definition, 'questions'>, answers: AnswerMap, opts: EffectiveOptions = {}): Record<string, AnswerValue> {
  return resolveVisibility(def, answers, opts).answers;
}

export function isQuestionVisible(def: Pick<Definition, 'questions'>, answers: AnswerMap, questionId: string, opts: EffectiveOptions = {}): boolean {
  return resolveVisibility(def, answers, opts).visible.has(questionId);
}

/** Whether a question is required given the effective answers (an `unknown` condition means not required). */
export function isRequired(q: Question, effective: AnswerMap, opts: EffectiveOptions = {}): boolean {
  if (q.required === undefined || q.required === false) return false;
  if (q.required === true) return true;
  return evaluate(q.required, { answers: effective, facts: opts.facts ?? {} }) === true;
}

/** The submitter-facing layer (D-41): `visibleAnswers[q] = {value, ...}` flattened to a plain answer map. */
export function visibleAnswerValues(visibleAnswers: Readonly<Record<string, { value: AnswerValue } | undefined>>): Record<string, AnswerValue> {
  const out: Record<string, AnswerValue> = {};
  for (const [k, v] of Object.entries(visibleAnswers)) if (v !== undefined && v.value !== undefined) out[k] = v.value;
  return out;
}
