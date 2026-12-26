/** The rule builder's plain words: a rule, a test and the result of a "Try it" read back as sentences. */
import type { AnswerValue, Condition, Question } from '@intake/shared/definitions/types';
import type { ExplainLeaf, Truth } from '@intake/shared/engine/condition/index';
import { UNKNOWN } from '@intake/shared/engine/condition/index';
import { formatAnswer } from '../fields/registry.ts';
import { OPERATOR_TEXT, isObj, opKeys, refOf } from './conditionBasics.ts';

export interface WordsContext {
  questions: ReadonlyMap<string, Question>;
  facts?: ReadonlyMap<string, string>;
}

const quote = (s: string): string => `“${s}”`;
const subjectOf = (ref: unknown, ctx: WordsContext): string => {
  const r = refOf(ref);
  if (!r) return 'something';
  if (r.fact) return ctx.facts?.get(r.ref) ?? r.ref;
  return quote(ctx.questions.get(r.ref)?.label ?? r.ref);
};
const optionLabel = (ref: unknown, id: unknown, ctx: WordsContext): string => {
  const r = refOf(ref);
  const label = r ? ctx.questions.get(r.ref)?.options?.find((o) => o.id === id)?.label : undefined;
  return quote(label ?? String(id));
};

/** One test, in words: `“Is a vendor involved?” is Yes`. */
export function leafSentence(c: Condition, ctx: WordsContext): string {
  const body = c as unknown as Record<string, unknown>;
  const [op] = opKeys(c);
  if (op === undefined) return 'an unfinished condition';
  if (op === 'const') return body['const'] === true ? 'always' : 'never';
  if (op === 'isTrue') return `${subjectOf(body[op], ctx)} is Yes`;
  if (op === 'answered') return `${subjectOf(body[op], ctx)} has been answered`;
  const arg = body[op];
  if (!Array.isArray(arg)) return 'an unfinished condition';
  const subject = subjectOf(arg[0], ctx);
  const operand = arg[1];
  const q = ctx.questions.get(refOf(arg[0])?.ref ?? '');
  switch (op) {
    case 'eq':
      if (typeof operand === 'boolean') return `${subject} is ${operand ? 'Yes' : 'No'}`;
      return q?.options ? `${subject} is ${optionLabel(arg[0], operand, ctx)}` : `${subject} is ${typeof operand === 'number' ? String(operand) : quote(String(operand))}`;
    case 'in':
      return `${subject} is one of ${(Array.isArray(operand) ? operand : []).map((o) => optionLabel(arg[0], o, ctx)).join(', ')}`;
    case 'includes':
      return `${subject} includes ${optionLabel(arg[0], operand, ctx)}`;
    default:
      return `${subject} ${OPERATOR_TEXT[op] ?? op} ${String(operand)}`;
  }
}

/** A whole rule as one sentence, mirroring its groups: `“A” is Yes and either “B” is No or “C” is Yes`. */
export function describeCondition(cond: Condition, ctx: WordsContext): string {
  const body = cond as unknown as Record<string, unknown>;
  const [op] = opKeys(cond);
  const join = (list: unknown, word: string, nested: boolean): string => {
    const parts = (Array.isArray(list) ? list : []).map((x) => describeCondition(x as Condition, ctx));
    if (parts.length === 0) return 'nothing is set';
    if (parts.length === 1) return parts[0]!;
    const text = parts.join(` ${word} `);
    return nested ? `(${text})` : text;
  };
  if (op === 'all') return join(body['all'], 'and', false);
  if (op === 'any') return (Array.isArray(body['any']) && body['any'].length > 1 ? 'either ' : '') + join(body['any'], 'or', false);
  if (op === 'not') {
    const inner = body['not'];
    const [innerOp] = opKeys(inner);
    if (innerOp === 'any' && isObj(inner))
      return `none of these is true: ${(Array.isArray(inner['any']) ? inner['any'] : []).map((x) => describeCondition(x as Condition, ctx)).join('; ')}`;
    if (innerOp === 'all' && isObj(inner))
      return `these are not all true: ${(Array.isArray(inner['all']) ? inner['all'] : []).map((x) => describeCondition(x as Condition, ctx)).join('; ')}`;
    return `it is not the case that ${describeCondition(inner as Condition, ctx)}`;
  }
  return leafSentence(cond, ctx);
}

/** The words for the result of a "Try it", with the parts that decided it. */
export function explainLeafText(leaf: ExplainLeaf, ctx: WordsContext): string {
  const r = refOf(leaf.ref);
  const q = r && !r.fact ? ctx.questions.get(r.ref) : undefined;
  const part =
    leaf.op === 'invalid' || leaf.op === 'const'
      ? 'this part'
      : leafSentence((leaf.op === 'answered' || leaf.op === 'isTrue' ? { [leaf.op]: leaf.ref } : { [leaf.op]: [leaf.ref, leaf.operand] }) as unknown as Condition, ctx);
  const shown = leaf.actual === undefined || leaf.actual === null ? undefined : q ? formatAnswer(q, leaf.actual as AnswerValue) : String(leaf.actual);
  const answered = r ? `${subjectOf(leaf.ref, ctx)} ${shown === undefined || shown === '' ? 'was not answered' : `was answered ${shown}`}` : 'This part could not be read';
  const verdict = leaf.result === UNKNOWN ? 'cannot be decided yet' : leaf.result ? 'is met' : 'is not met';
  return `${answered}, so the test ${part} ${verdict}.`;
}

export const truthWords = (t: Truth, yes: string, no: string, unknown = 'Cannot be decided yet'): string => (t === UNKNOWN ? unknown : t ? yes : no);
