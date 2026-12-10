// Plain-language reason text. Every phrase cites a question label (ARCH Dyn-5).
import type { AnswerValue } from '../../definitions/types.ts';
import type { ExplainLeaf } from '../condition/evaluate.ts';

export function formatValue(v: unknown): string {
  if (v === undefined || v === null) return 'not answered';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number' || typeof v === 'string') return String(v);
  if (typeof v === 'object') {
    const o = v as Partial<Record<string, unknown>> & AnswerValue;
    if ('amount' in o && typeof o.amount === 'number') return String(o.amount);
    if ('value' in o && typeof o.value === 'boolean') return o.value ? 'Yes' : 'No';
    if ('selected' in o && Array.isArray(o.selected)) return o.selected.join(', ');
    if ('displayName' in o && typeof o.displayName === 'string') return o.displayName;
  }
  return 'an unreadable value';
}

const OP_TEXT: Record<string, string> = {
  gt: 'more than',
  gte: 'at least',
  lt: 'less than',
  lte: 'at most',
  eq: 'equal to',
  in: 'one of',
  includes: 'including',
};

export function refLabel(leaf: ExplainLeaf, labels: ReadonlyMap<string, string>): string | undefined {
  const ref = leaf.ref as { answer?: unknown; fact?: unknown } | undefined;
  if (!ref) return undefined;
  if (typeof ref.answer === 'string') return labels.get(ref.answer) ?? ref.answer;
  if (typeof ref.fact === 'string') return labels.get(ref.fact) ?? ref.fact;
  return undefined;
}

/** One clause per leaf, e.g. `"Estimated hours" is 90 (rule: more than 80)`. */
export function describeLeaf(leaf: ExplainLeaf, labels: ReadonlyMap<string, string>): string {
  const name = refLabel(leaf, labels);
  if (name === undefined) return leaf.label ?? 'a rule condition';
  const quoted = `"${name}"`;
  if (leaf.result === 'unknown') return `${quoted} is not answered`;
  const rule = OP_TEXT[leaf.op];
  const operand = Array.isArray(leaf.operand) ? leaf.operand.join(', ') : formatValue(leaf.operand);
  const tail = rule !== undefined ? ` (rule: ${rule} ${operand})` : '';
  if (leaf.op === 'answered') return `${quoted} is ${leaf.result ? 'answered' : 'not answered'}`;
  return `${quoted} is ${formatValue(leaf.actual)}${tail}`;
}

export function describeLeaves(leaves: readonly ExplainLeaf[], labels: ReadonlyMap<string, string>): string {
  const parts = [...new Set(leaves.map((l) => describeLeaf(l, labels)))];
  return parts.join('; ');
}
