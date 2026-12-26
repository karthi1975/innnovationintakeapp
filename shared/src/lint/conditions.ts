import type { Condition, Question } from '../definitions/types.ts';
import {
  CLOSED_FIELD_TYPES,
  CONDITION_COMPARISONS,
  OPERATOR_FIELD_TYPES,
  isConditionOperator,
  type ComparisonOperator,
} from '../definitions/registries.ts';
import { conditionDepth } from '../engine/condition/analyze.ts';
import { MAX_CONDITION_DEPTH } from '../engine/condition/evaluate.ts';
import { factProblem, valueProblem } from './conditionValues.ts';
import type { LintContext } from './context.ts';
import type { LintEntity } from './types.ts';

/** Where a condition lives decides what it may read. */
export type ConditionScope =
  | { kind: 'question'; ownerId: string; decides?: 'required' }
  | { kind: 'routing'; pass: 1 | 2 }
  | { kind: 'workflow' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isComparison = (op: string): op is ComparisonOperator => (CONDITION_COMPARISONS as readonly string[]).includes(op);

export function checkCondition(ctx: LintContext, cond: Condition, scope: ConditionScope, path: string, entity?: LintEntity): void {
  if (conditionDepth(cond) > MAX_CONDITION_DEPTH) {
    ctx.report('condition-too-deep', `This condition is nested more than ${MAX_CONDITION_DEPTH} levels deep. Split it into simpler conditions.`, path, entity);
    return;
  }
  visit(ctx, cond, scope, path, entity);
}

function visit(ctx: LintContext, node: unknown, scope: ConditionScope, path: string, entity?: LintEntity): void {
  if (!isObj(node)) {
    ctx.report('unknown-operator', 'This condition is not valid. Each condition must use exactly one operator.', path, entity);
    return;
  }
  const ops = Object.keys(node).filter((k) => k !== 'label');
  const op = ops[0];
  if (ops.length !== 1 || op === undefined || !isConditionOperator(op)) {
    ctx.report('unknown-operator', `This condition must use exactly one known operator, but it has: ${ops.join(', ') || 'nothing'}.`, path, entity);
    return;
  }
  const arg = node[op];
  if (op === 'all' || op === 'any') {
    if (!Array.isArray(arg)) {
      ctx.report('unknown-operator', `"${op}" needs a list of conditions.`, `${path}.${op}`, entity);
      return;
    }
    if (op === 'any' && arg.length === 0) ctx.report('condition-never-met', '"Any of" has no conditions in it, so it can never be met. Add a condition, or remove it.', `${path}.any`, entity);
    arg.forEach((c, i) => visit(ctx, c, scope, `${path}.${op}[${i}]`, entity));
    return;
  }
  if (op === 'not') {
    visit(ctx, arg, scope, `${path}.not`, entity);
    return;
  }
  if (op === 'const') {
    if (typeof arg !== 'boolean') ctx.report('unknown-operator', '"const" must be true or false.', `${path}.const`, entity);
    return;
  }
  if (!isComparison(op)) return;
  const unary = op === 'answered' || op === 'isTrue';
  const ref = unary ? arg : Array.isArray(arg) ? arg[0] : undefined;
  const operand = unary ? undefined : Array.isArray(arg) ? arg[1] : undefined;
  if (!isObj(ref) || (typeof ref['answer'] !== 'string' && typeof ref['fact'] !== 'string') || (!unary && (!Array.isArray(arg) || arg.length !== 2))) {
    ctx.report('unknown-operator', `"${op}" is malformed: it needs ${unary ? 'a question or fact' : 'a question or fact and a value'}.`, `${path}.${op}`, entity);
    return;
  }
  if (typeof ref['answer'] === 'string') checkAnswerRef(ctx, ref['answer'], op, operand, scope, `${path}.${op}`, entity);
  else if (typeof ref['fact'] === 'string') checkFactRef(ctx, ref['fact'], op, operand, scope, `${path}.${op}`, entity);
}

function checkAnswerRef(ctx: LintContext, id: string, op: ComparisonOperator, operand: unknown, scope: ConditionScope, path: string, entity?: LintEntity): void {
  const q = ctx.questions.get(id);
  if (!q) {
    ctx.report('unknown-question', `This condition refers to question "${id}", which does not exist.`, path, entity);
    return;
  }
  const label = ctx.describeQuestion(id);
  if (scope.kind === 'question') {
    const own = ctx.engineOrder.get(scope.ownerId) ?? Infinity;
    const theirs = ctx.engineOrder.get(id) ?? Infinity;
    if (id === scope.ownerId) ctx.report('condition-forward-reference', `${label} cannot depend on its own answer.`, path, entity);
    else if (theirs >= own && scope.decides === 'required') {
      // "Required" is worked out when every answer is known, so this rule works; the person only learns late that the question is required.
      ctx.report('required-reads-later', `Whether this question is required depends on ${label}, which comes later in the list of questions. It works, but people learn it only after they answer the later one.`, path, entity);
    } else if (theirs >= own) {
      ctx.report(
        'condition-forward-reference',
        `This condition reads ${label}, which comes later in the list of questions than the question it controls, so its answer is not known yet when this is worked out. Move that question up in the list, or read an earlier one.`,
        path,
        entity,
      );
    }
  }
  if (scope.kind === 'routing' && !(CLOSED_FIELD_TYPES as readonly string[]).includes(q.type)) {
    ctx.report('routing-open-type', `Computed routing reads ${label}, a "${q.type}" question. Routing may only read closed questions (number, money, single choice, multiple choice, yes/no).`, path, entity);
  }
  const allowed: readonly string[] = OPERATOR_FIELD_TYPES[op];
  if (!allowed.includes(q.type)) {
    ctx.report('condition-type-mismatch', `"${op}" cannot be used on ${label}, which is a "${q.type}" question. It works on: ${allowed.join(', ')}.`, path, entity);
    return;
  }
  const problem = valueProblem(q, op, operand, label);
  if (problem) ctx.report(problem.rule, problem.message, path, entity);
  checkOptionOperand(ctx, q, op, operand, label, path, entity);
}

function checkOptionOperand(ctx: LintContext, q: Question, op: ComparisonOperator, operand: unknown, label: string, path: string, entity?: LintEntity): void {
  const isChoice = q.type === 'singleChoice' || q.type === 'multiChoice';
  if (!isChoice || (op !== 'eq' && op !== 'in' && op !== 'includes')) return;
  const optionIds = new Set((q.options ?? []).map((o) => o.id));
  const given = op === 'in' ? (Array.isArray(operand) ? operand : []) : [operand];
  for (const v of given) {
    if (typeof v !== 'string' || !optionIds.has(v)) {
      ctx.report('unknown-option', `This condition compares ${label} with "${String(v)}", which is not one of its options.`, path, entity);
    }
  }
}

function checkFactRef(ctx: LintContext, id: string, op: ComparisonOperator, operand: unknown, scope: ConditionScope, path: string, entity?: LintEntity): void {
  if (!ctx.factIds.has(id)) {
    ctx.report('unknown-fact', `This condition refers to the derived fact "${id}", which is not defined.`, path, entity);
    return;
  }
  const problem = factProblem(id, op, operand);
  if (problem) ctx.report(problem.rule, problem.message, path, entity);
  if (scope.kind === 'question') {
    ctx.report('fact-in-question-condition', `Question conditions cannot read the derived fact "${id}". Only routing and workflow conditions may.`, path, entity);
  } else if (scope.kind === 'routing' && scope.pass === 1) {
    ctx.report('pass1-reads-derived-fact', `A pass-1 routing rule reads the derived fact "${id}", which is only known after pass 1. Make the rule pass 2 or remove the fact.`, path, entity);
  }
}

/** Constant folding: true when the condition can never be true. */
export function neverTrue(c: unknown): boolean {
  if (!isObj(c)) return false;
  if (typeof c['const'] === 'boolean') return c['const'] === false;
  if (Array.isArray(c['all'])) return c['all'].some(neverTrue);
  if (Array.isArray(c['any'])) return c['any'].every(neverTrue);
  if ('not' in c) return alwaysTrue(c['not']);
  return false;
}

export function alwaysTrue(c: unknown): boolean {
  if (!isObj(c)) return false;
  if (typeof c['const'] === 'boolean') return c['const'] === true;
  if (Array.isArray(c['all'])) return c['all'].every(alwaysTrue);
  if (Array.isArray(c['any'])) return c['any'].some(alwaysTrue);
  if ('not' in c) return neverTrue(c['not']);
  return false;
}
