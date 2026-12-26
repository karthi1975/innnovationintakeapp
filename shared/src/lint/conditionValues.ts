// What a comparison compares WITH. A value of the wrong kind is a mistake whatever was meant, so it is an error. A value of the right kind
// that no answer can reach works as written ("never"), so it is a warning: an admin may publish it after reading it.
import type { FieldType, Question } from '../definitions/types.ts';
import type { ComparisonOperator } from '../definitions/registries.ts';
import { validateAnswer } from '../engine/answers/validate.ts';

type Kind = 'number' | 'boolean' | 'string';
const KIND: Partial<Record<FieldType, Kind>> = { number: 'number', money: 'number', yesNo: 'boolean', yesNoDescribe: 'boolean', shortText: 'string', date: 'string' };
const KIND_WORDS: Record<Kind, string> = { number: 'a number', boolean: 'true or false', string: 'text' };
const isKind = (v: unknown, kind: Kind): boolean => (kind === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeof v === kind);

export type ValueProblem = { rule: 'condition-type-mismatch' | 'condition-never-met'; message: string };

const wrongKind = (label: string, value: unknown, kind: Kind): ValueProblem => ({
  rule: 'condition-type-mismatch',
  message: `This condition compares ${label} with ${JSON.stringify(value)}, but its answer is ${KIND_WORDS[kind]}, so the two can never match. Compare it with ${KIND_WORDS[kind]}.`,
});
const neverMet = (label: string, why: string): ValueProblem => ({ rule: 'condition-never-met', message: `This condition on ${label} can never be met: ${why}.` });

/** Whether the question would accept `v` as its answer (its limits, a real date, text that is not blank). */
function canBe(q: Question, v: unknown): boolean {
  if (typeof v === 'string' && v.trim() === '') return false;
  if (q.type === 'money') return validateAnswer(q, { amount: v, currency: 'USD' }).ok;
  if (q.type === 'yesNoDescribe') return true;
  return validateAnswer(q, v).ok;
}

function outOfReach(q: Question, op: ComparisonOperator, v: number): boolean {
  const max = q.constraints?.max ?? Infinity;
  const min = Math.max(q.constraints?.min ?? -Infinity, q.type === 'money' ? 0 : -Infinity);
  if (op === 'gt') return max <= v;
  if (op === 'gte') return max < v;
  if (op === 'lt') return min >= v;
  return op === 'lte' && min > v;
}

/** What is wrong with the value a question is compared with, if anything. Whether a choice exists is checked by the caller. */
export function valueProblem(q: Question, op: ComparisonOperator, operand: unknown, label: string): ValueProblem | null {
  if (op === 'answered' || op === 'isTrue') return null;
  if (op === 'in') {
    if (!Array.isArray(operand))
      return { rule: 'condition-type-mismatch', message: `"in" compares ${label} with a list of values, but it was given ${JSON.stringify(operand)}. Put the values in a list.` };
    if (operand.length === 0) return neverMet(label, 'its list of values is empty');
  }
  const kind = KIND[q.type];
  if (kind === undefined) return null;
  const values: unknown[] = op === 'in' ? (operand as unknown[]) : [operand];
  const wrong = values.find((v) => !isKind(v, kind));
  if (wrong !== undefined || values.includes(undefined)) return wrongKind(label, wrong, kind);
  if (op === 'eq' || op === 'in') return values.some((v) => canBe(q, v)) ? null : neverMet(label, `${values.map((v) => JSON.stringify(v)).join(', ')} cannot be an answer to it`);
  return outOfReach(q, op, operand as number)
    ? neverMet(label, `the limits on its answer rule out ${op === 'gt' || op === 'gte' ? 'anything that high' : 'anything that low'}`)
    : null;
}

/** The only derived fact is a count of routed domains: a number, which cannot be true or hold options. */
export function factProblem(id: string, op: ComparisonOperator, operand: unknown): ValueProblem | null {
  if (op === 'answered') return null;
  if (op === 'isTrue' || op === 'includes')
    return { rule: 'condition-type-mismatch', message: `"${op}" cannot be used on the derived fact "${id}", which is a number. Compare it with a number.` };
  if (op === 'in' && Array.isArray(operand) && operand.length === 0) return neverMet(`the derived fact "${id}"`, 'its list of values is empty');
  const values: unknown[] = op === 'in' && Array.isArray(operand) ? operand : [operand];
  const wrong = values.findIndex((v) => !isKind(v, 'number'));
  return wrong < 0 ? null : wrongKind(`the derived fact "${id}"`, values[wrong], 'number');
}
