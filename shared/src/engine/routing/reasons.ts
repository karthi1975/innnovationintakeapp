// Plain-language reason text. Every phrase cites a question label (ARCH Dyn-5).
import type { AnswerValue } from '../../definitions/types.ts';
import type { ExplainLeaf } from '../condition/evaluate.ts';
import type { DomainRoutingResult, TriggerKind } from './types.ts';

/** Option labels per question id, then per option id. */
export type OptionLabels = ReadonlyMap<string, ReadonlyMap<string, string>>;

const UNSURE = 'unsure';

export function formatValue(v: unknown, opts?: ReadonlyMap<string, string>): string {
  if (v === undefined || v === null) return 'not answered';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string') return opts?.get(v) ?? v;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') {
    const o = v as Partial<Record<string, unknown>> & AnswerValue;
    if ('amount' in o && typeof o.amount === 'number') return String(o.amount);
    if ('value' in o && typeof o.value === 'boolean') return o.value ? 'Yes' : 'No';
    if ('selected' in o && Array.isArray(o.selected)) return o.selected.map((x) => (typeof x === 'string' ? (opts?.get(x) ?? x) : String(x))).join(', ');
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

function answerId(leaf: ExplainLeaf): string | undefined {
  const ref = leaf.ref as { answer?: unknown } | undefined;
  return typeof ref?.answer === 'string' ? ref.answer : undefined;
}

function selectedIds(v: unknown): readonly unknown[] | undefined {
  if (typeof v !== 'object' || v === null || !('selected' in v)) return undefined;
  const sel = (v as { selected: unknown }).selected;
  return Array.isArray(sel) && sel.length > 0 ? sel : undefined;
}

/** True when the leaf's actual answer is Unsure; a multi-select counts only when every selected option is Unsure. */
function isUnsureAnswer(actual: unknown): boolean {
  const sel = selectedIds(actual);
  return sel !== undefined ? sel.every((x) => x === UNSURE) : actual === UNSURE;
}

/**
 * Plain wording for definitions whose requester answers route the request (`routingConfirmation: 'none'`): the answer
 * as it was given, and a count in words, with no rule syntax. `domainLabel` is the domain the rule routes.
 */
export interface PlainReasons {
  domainLabel: string;
}

/** One clause per leaf, e.g. `"Estimated hours" is 90 (rule: more than 80)`. Option ids print as option labels. */
export function describeLeaf(
  leaf: ExplainLeaf,
  labels: ReadonlyMap<string, string>,
  optionLabels?: OptionLabels,
  plain?: PlainReasons,
): string {
  const name = refLabel(leaf, labels);
  if (name === undefined) return leaf.label ?? 'a rule condition';
  const quoted = `"${name}"`;
  if (leaf.result === 'unknown') return `${quoted} is not answered`;
  const id = answerId(leaf);
  const opts = id === undefined ? undefined : optionLabels?.get(id);
  if (plain !== undefined && leaf.op !== 'answered') {
    const ref = leaf.ref as { fact?: unknown } | undefined;
    if (typeof ref?.fact === 'string' && leaf.op === 'gte' && typeof leaf.actual === 'number') {
      const n = leaf.actual;
      return `${n} other IT ${n === 1 ? 'domain is' : 'domains are'} involved, and ${plain.domainLabel} is added when ${formatValue(leaf.operand)} or more are`;
    }
    return `${quoted} was answered ${formatValue(leaf.actual, opts)}`;
  }
  const rule = OP_TEXT[leaf.op];
  const operand = Array.isArray(leaf.operand)
    ? leaf.operand.map((x) => formatValue(x, opts)).join(', ')
    : formatValue(leaf.operand, opts);
  const tail = rule !== undefined ? ` (rule: ${rule} ${operand})` : '';
  if (leaf.op === 'answered') {
    // A multi-select answer names the selected option labels so the record shows what triggered the rule.
    if (leaf.result && selectedIds(leaf.actual) !== undefined) return `${quoted} is ${formatValue(leaf.actual, opts)}`;
    return `${quoted} is ${leaf.result ? 'answered' : 'not answered'}`;
  }
  return `${quoted} is ${formatValue(leaf.actual, opts)}${tail}`;
}

export function describeLeaves(
  leaves: readonly ExplainLeaf[],
  labels: ReadonlyMap<string, string>,
  optionLabels?: OptionLabels,
  plain?: PlainReasons,
): string {
  const parts = [...new Set(leaves.map((l) => describeLeaf(l, labels, optionLabels, plain)))];
  return parts.join('; ');
}

/**
 * The reason of a routed domain, built from the leaves that actually held (the engine's deciding leaves): one sentence each, the
 * rule's own label for the condition and then the question and the answer given. A leaf with no label reads as the question and the
 * answer alone; a count of other domains reads as its own sentence. Empty when no held leaf cites a question or a fact.
 */
export function heldClauseList(leaves: readonly ExplainLeaf[], labels: ReadonlyMap<string, string>, optionLabels: OptionLabels | undefined, domainLabel: string): string[] {
  const clauses = leaves
    .filter((l) => l.result === true && l.ref !== undefined)
    .map((l) => {
      const said = describeLeaf(l, labels, optionLabels, { domainLabel });
      const isCount = typeof (l.ref as { fact?: unknown }).fact === 'string';
      return isCount || l.label === undefined ? said : `${l.label}: ${said}`;
    });
  return [...new Set(clauses)].map((c) => `${c}.`);
}

export const heldClauses = (leaves: readonly ExplainLeaf[], labels: ReadonlyMap<string, string>, optionLabels: OptionLabels | undefined, domainLabel: string): string =>
  heldClauseList(leaves, labels, optionLabels, domainLabel).join(' ');

/** The question labels and option labels of a definition, as the reasons name them. */
export function labelMapsOf(def: { questions: readonly { id: string; label: string; options?: readonly { id: string; label: string }[] | undefined }[] }): { labels: Map<string, string>; optionLabels: Map<string, ReadonlyMap<string, string>> } {
  const labels = new Map<string, string>();
  const optionLabels = new Map<string, ReadonlyMap<string, string>>();
  for (const q of def.questions) {
    labels.set(q.id, q.label);
    if (q.options) optionLabels.set(q.id, new Map(q.options.map((o) => [o.id, o.label])));
  }
  return { labels, optionLabels };
}

/**
 * One line per held reason of a routed domain (ADR-E9), rebuilt from the stored rule trace, never cut out of the sentence.
 * Given only when the lines, joined with a space, are exactly the stored `finalReason`, and only for two or more (one line
 * says nothing the sentence does not). A decision by hand, an AI add, an undecided domain or a label changed since give
 * `undefined`, and the sentence stands alone.
 */
export function routedReasonLines(result: DomainRoutingResult, labels: ReadonlyMap<string, string>, optionLabels: OptionLabels | undefined): string[] | undefined {
  if (result.computed !== 'routed' || result.final !== true || result.override !== undefined || result.manualDecision !== undefined) return undefined;
  const lines = heldClauseList(result.trace, labels, optionLabels, result.domainLabel);
  return lines.length >= 2 && lines.join(' ') === result.finalReason ? lines : undefined;
}

/**
 * Why a routed domain was triggered (ADR-R9). Looks only at the rule's true leaves (`trace`):
 * - `alsoNeeded`: the only true leaves read a derived fact (Project Management by count);
 * - `toCheck`: every true answer leaf is an `unsure` answer;
 * - `needed`: some true answer leaf is not `unsure`.
 * Undefined when the rule did not route the domain (not routed, undetermined, manual).
 */
export function triggerKind(result: Pick<DomainRoutingResult, 'computed' | 'trace'>): TriggerKind | undefined {
  if (result.computed !== 'routed') return undefined;
  const trueLeaves = result.trace.filter((l) => l.result === true && l.ref !== undefined);
  const answerLeaves = trueLeaves.filter((l) => answerId(l) !== undefined);
  if (answerLeaves.length === 0) return trueLeaves.length > 0 ? 'alsoNeeded' : undefined;
  return answerLeaves.every((l) => isUnsureAnswer(l.actual)) ? 'toCheck' : 'needed';
}
