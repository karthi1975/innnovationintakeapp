// "Explain" a condition on sample answers, in words (ARCH "Condition semantics"): the leaves that decided the result.
// The editor evaluates show/hide itself in the browser for the live preview; this answers "why" in plain language.
import type { ExplainedLeaf, ExplainRequest, ExplainResponse } from '@intake/shared/api/admin';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { explain, type ExplainLeaf, type Truth } from '@intake/shared/engine/condition/evaluate';
import { checkCondition } from '@intake/shared/lint/conditions';
import { createContext } from '@intake/shared/lint/context';
import type { AuthContext } from '@intake/shared/ports/models';
import { invalid, notFound } from '../../http/domainError.ts';
import type { AdminDeps } from './deps.ts';
import { requireAdmin, requireType } from './shared.ts';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function show(value: unknown, q: Question | undefined): string {
  const optionLabel = (id: unknown): string => q?.options?.find((o) => o.id === id)?.label ?? String(id);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return q?.options ? optionLabel(value) : `"${value}"`;
  if (typeof value === 'number') return String(value);
  if (isObj(value)) {
    if (Array.isArray(value['selected'])) return (value['selected'] as unknown[]).map(optionLabel).join(', ') || 'nothing selected';
    if (typeof value['amount'] === 'number') return `$${value['amount']}`;
    if (typeof value['value'] === 'boolean') return value['value'] ? 'Yes' : 'No';
    if (typeof value['displayName'] === 'string') return value['displayName'];
  }
  return JSON.stringify(value);
}

function need(leaf: ExplainLeaf, q: Question | undefined): string {
  const operand = leaf.operand;
  switch (leaf.op) {
    case 'eq':
      return `it must be ${show(operand, q)}`;
    case 'in':
      return `it must be one of ${(Array.isArray(operand) ? operand : []).map((o) => show(o, q)).join(', ')}`;
    case 'includes':
      return `it must include ${show(operand, q)}`;
    case 'gt':
      return `it must be more than ${String(operand)}`;
    case 'gte':
      return `it must be at least ${String(operand)}`;
    case 'lt':
      return `it must be less than ${String(operand)}`;
    case 'lte':
      return `it must be at most ${String(operand)}`;
    case 'answered':
      return 'it must be answered';
    case 'isTrue':
      return 'it must be Yes';
    case 'const':
      return `this part is always ${leaf.result === true ? 'met' : 'not met'}`;
    default:
      return 'this part of the condition is not valid';
  }
}

function sentence(leaf: ExplainLeaf, def: Definition): string {
  const answerId = leaf.ref && 'answer' in leaf.ref ? leaf.ref.answer : undefined;
  const q = answerId === undefined ? undefined : def.questions.find((x) => x.id === answerId);
  const name = leaf.ref ? (answerId !== undefined ? `"${q?.label ?? answerId}"` : `The fact "${(leaf.ref as { fact: string }).fact}"`) : 'This part';
  const verdict = leaf.result === true ? 'met' : leaf.result === false ? 'not met' : 'undecided';
  const lead = leaf.label ? `"${leaf.label}": ` : '';
  if (leaf.op === 'const') return `${lead}${need(leaf, q)}.`;
  const actual = leaf.actual === undefined ? 'has no answer' : `was answered ${show(leaf.actual, q)}`;
  return `${lead}${name} ${actual}, and ${need(leaf, q)}, so this is ${verdict}.`;
}

const SUMMARY: Record<string, string> = { true: 'The condition is met.', false: 'The condition is not met.', unknown: 'The condition cannot be decided from these answers.' };

export async function explainCondition(deps: AdminDeps, actor: AuthContext, typeId: string, input: ExplainRequest): Promise<ExplainResponse> {
  requireAdmin(actor);
  await requireType(deps, typeId);
  const draft = await deps.definitionStore.getDraft(typeId);
  if (!draft) throw notFound('There is no draft yet. Open one first.');
  const ctx = createContext(draft.body, {});
  checkCondition(ctx, input.condition, { kind: 'workflow' }, 'condition');
  const errors = ctx.issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) throw invalid(`This condition cannot be evaluated: ${errors[0]?.message ?? ''}`, { condition: errors.map((i) => i.message) });
  const answers = input.answers as Record<string, AnswerValue>;
  const result = explain(input.condition, { answers, ...(input.facts ? { facts: input.facts } : {}) });
  const leaves: ExplainedLeaf[] = result.leaves.map((l) => ({ result: l.result, text: sentence(l, draft.body) }));
  return { result: result.result as Truth, summary: SUMMARY[String(result.result)] ?? '', leaves };
}
