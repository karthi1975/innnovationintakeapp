/**
 * The rule builder's model (D-8): a show/hide rule is picked from lists, never typed as code. This file is the
 * pure part: which operators a question type allows, how the picked rows become a `Condition` (and back), the plain
 * sentence that reads a rule back (in `conditionWords.ts`). Nothing here branches on a field
 * type by name: the table below is keyed by type, and what a type allows comes from the shared `OPERATOR_FIELD_TYPES`.
 */
import { OPERATOR_FIELD_TYPES, type ComparisonOperator } from '@intake/shared/definitions/registries';
import type { Condition, FieldType, Literal, Question, Ref } from '@intake/shared/definitions/types';
import { OPERATOR_TEXT, isObj, opKeys, refOf } from './conditionBasics.ts';

// The words moved to their own file; every name is still exported from here.
export { describeCondition, explainLeafText, leafSentence, truthWords, type WordsContext } from './conditionWords.ts';

/** What kind of value a comparison on this type takes. */
export type ValueKind = 'none' | 'option' | 'options' | 'number' | 'text' | 'date';

/** How a question type's value is picked when a rule compares it with one value. */
const COMPARE_VALUE: Readonly<Record<FieldType, ValueKind>> = {
  shortText: 'text',
  longText: 'none',
  number: 'number',
  money: 'number',
  date: 'date',
  singleChoice: 'option',
  multiChoice: 'option',
  yesNo: 'none',
  yesNoDescribe: 'none',
  person: 'none',
  approvedSponsor: 'none',
  moneyRange: 'none',
  table: 'none',
};

/** Types answered with Yes or No: they get "is Yes" and "is No" instead of a value box. */
const YES_NO: Readonly<Record<FieldType, boolean>> = {
  shortText: false,
  longText: false,
  number: false,
  money: false,
  date: false,
  singleChoice: false,
  multiChoice: false,
  yesNo: true,
  yesNoDescribe: true,
  person: false,
  approvedSponsor: false,
  moneyRange: false,
  table: false,
};

/** Types a rule may NOT use as a plain-language operand in routing (open text): the server refuses them too. */
export const isClosedForRouting = (q: Question): boolean => ['number', 'money', 'singleChoice', 'multiChoice', 'yesNo'].includes(q.type);

export interface OperatorChoice {
  id: string;
  label: string;
  value: ValueKind;
}

const has = (op: ComparisonOperator, q: Question): boolean => (OPERATOR_FIELD_TYPES[op] as readonly string[]).includes(q.type);

/** The operators this question's type allows, in the order a person would look for them. Nothing else is offered. */
export function operatorsFor(q: Question): OperatorChoice[] {
  const out: OperatorChoice[] = [];
  const kind = COMPARE_VALUE[q.type];
  if (YES_NO[q.type]) {
    if (has('isTrue', q)) out.push({ id: 'yes', label: OPERATOR_TEXT['yes']!, value: 'none' });
    if (has('eq', q)) out.push({ id: 'no', label: OPERATOR_TEXT['no']!, value: 'none' });
  } else {
    if (has('eq', q) && kind !== 'none')
      out.push({ id: 'eq', label: kind === 'option' ? OPERATOR_TEXT['is']! : kind === 'date' ? OPERATOR_TEXT['isOn']! : OPERATOR_TEXT['isExactly']!, value: kind });
    if (has('in', q) && kind === 'option') out.push({ id: 'in', label: OPERATOR_TEXT['oneOf']!, value: 'options' });
    if (has('includes', q)) out.push({ id: 'includes', label: OPERATOR_TEXT['includes']!, value: 'option' });
    for (const op of ['gt', 'gte', 'lt', 'lte'] as const) if (has(op, q)) out.push({ id: op, label: OPERATOR_TEXT[op]!, value: 'number' });
  }
  if (has('answered', q)) out.push({ id: 'answered', label: OPERATOR_TEXT['answered']!, value: 'none' });
  return out;
}

// ── the picked rows ──

export interface LeafRow {
  kind: 'leaf';
  key: string;
  /** A question id, or a derived fact id when `fact` is set. */
  ref: string;
  fact: boolean;
  op: string;
  /** Text of the value: an option id, a number as typed, a date, text. For "is one of": ids joined by a newline. */
  value: string;
}
export type GroupMode = 'all' | 'any' | 'none' | 'notAll';
export interface GroupRow {
  kind: 'group';
  key: string;
  mode: GroupMode;
  children: RowNode[];
}
export type RowNode = LeafRow | GroupRow;

export const GROUP_MODE_TEXT: Readonly<Record<GroupMode, string>> = {
  all: 'All of these are true',
  any: 'Any of these is true',
  none: 'None of these is true',
  notAll: 'Not all of these are true',
};

let counter = 0;
export const rowKey = (): string => `row${(counter += 1)}`;
export const emptyLeaf = (): LeafRow => ({ kind: 'leaf', key: rowKey(), ref: '', fact: false, op: '', value: '' });
export const emptyGroup = (mode: GroupMode = 'all'): GroupRow => ({ kind: 'group', key: rowKey(), mode, children: [emptyLeaf()] });

function leafFrom(c: Condition, byId: ReadonlyMap<string, Question>): LeafRow | null {
  const [op] = opKeys(c);
  const body = c as unknown as Record<string, unknown>;
  if (op === undefined || opKeys(c).length !== 1) return null;
  if (op === 'isTrue' || op === 'answered') {
    const r = refOf(body[op]);
    return r ? { kind: 'leaf', key: rowKey(), ...r, op: op === 'isTrue' ? 'yes' : 'answered', value: '' } : null;
  }
  const arg = body[op];
  if (!Array.isArray(arg) || arg.length !== 2) return null;
  const r = refOf(arg[0]);
  if (!r) return null;
  const q = byId.get(r.ref);
  const operand = arg[1];
  if (op === 'eq') {
    if (q !== undefined && YES_NO[q.type] && typeof operand === 'boolean') return { kind: 'leaf', key: rowKey(), ...r, op: operand ? 'yes' : 'no', value: '' };
    return { kind: 'leaf', key: rowKey(), ...r, op: 'eq', value: String(operand) };
  }
  if (op === 'in') return Array.isArray(operand) ? { kind: 'leaf', key: rowKey(), ...r, op: 'in', value: operand.map(String).join('\n') } : null;
  if (['includes', 'gt', 'gte', 'lt', 'lte'].includes(op)) return { kind: 'leaf', key: rowKey(), ...r, op, value: String(operand) };
  return null;
}

/** The rows for a condition, or null when it has a shape the builder cannot show (such a rule is replaced, never edited as code). */
export function rowsFromCondition(cond: Condition | null | undefined, byId: ReadonlyMap<string, Question>): GroupRow | null {
  if (!cond) return { kind: 'group', key: rowKey(), mode: 'all', children: [] };
  const node = (c: Condition): RowNode | null => {
    const group = (mode: GroupMode, list: unknown): GroupRow | null => {
      if (!Array.isArray(list)) return null;
      const children = list.map((x) => node(x as Condition));
      return children.every((x) => x !== null) ? { kind: 'group', key: rowKey(), mode, children: children as RowNode[] } : null;
    };
    const [op] = opKeys(c);
    const body = c as unknown as Record<string, unknown>;
    if (op === 'all') return group('all', body['all']);
    if (op === 'any') return group('any', body['any']);
    if (op === 'not') {
      const inner = body['not'];
      const [innerOp] = opKeys(inner);
      if (innerOp === 'any' && isObj(inner)) return group('none', inner['any']);
      if (innerOp === 'all' && isObj(inner)) return group('notAll', inner['all']);
      const leaf = isObj(inner) ? leafFrom(inner as unknown as Condition, byId) : null;
      return leaf ? { kind: 'group', key: rowKey(), mode: 'none', children: [leaf] } : null;
    }
    return leafFrom(c, byId);
  };
  const top = node(cond);
  if (!top) return null;
  return top.kind === 'group' ? top : { kind: 'group', key: rowKey(), mode: 'all', children: [top] };
}

const numberOf = (text: string): number | null => (text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : null);

/** A row that is not finished says what is missing; a finished row is null. */
export function leafProblem(row: LeafRow, byId: ReadonlyMap<string, Question>, facts: ReadonlyMap<string, string>): string | null {
  if (row.ref === '') return 'Choose a question.';
  const q = row.fact ? undefined : byId.get(row.ref);
  if (!row.fact && !q) return 'That question no longer exists. Choose another.';
  if (row.fact && !facts.has(row.ref)) return 'Choose a question.';
  if (row.op === '') return 'Choose how to compare.';
  if (row.fact) return ['gt', 'gte', 'lt', 'lte', 'eq'].includes(row.op) && numberOf(row.value) !== null ? null : 'Enter a number.';
  const choice = q ? operatorsFor(q).find((o) => o.id === row.op) : undefined;
  if (!choice) return 'That comparison does not fit this question. Choose another.';
  if (choice.value === 'number' && numberOf(row.value) === null) return 'Enter a number.';
  if (choice.value === 'option' && !(q?.options ?? []).some((o) => o.id === row.value)) return 'Choose an answer.';
  if (choice.value === 'options' && (row.value === '' || row.value.split('\n').some((v) => !(q?.options ?? []).some((o) => o.id === v)))) return 'Choose at least one answer.';
  if ((choice.value === 'text' || choice.value === 'date') && row.value.trim() === '') return 'Enter a value.';
  return null;
}

/** Every unfinished row (key to what is missing). Empty when the rows make a valid condition. */
export function problemsOf(root: GroupRow, byId: ReadonlyMap<string, Question>, facts: ReadonlyMap<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (n: RowNode): void => {
    if (n.kind === 'leaf') {
      const p = leafProblem(n, byId, facts);
      if (p) out.set(n.key, p);
    } else {
      if (n.children.length === 0) out.set(n.key, 'Add at least one condition.');
      n.children.forEach(walk);
    }
  };
  walk(root);
  return out;
}

function leafCondition(row: LeafRow, byId: ReadonlyMap<string, Question>): Condition {
  const ref: Ref = row.fact ? { fact: row.ref } : { answer: row.ref };
  const q = byId.get(row.ref);
  switch (row.op) {
    case 'yes':
      return { isTrue: ref };
    case 'no':
      return { eq: [ref, false] };
    case 'answered':
      return { answered: ref };
    case 'in':
      return { in: [ref, row.value.split('\n')] };
    case 'includes':
      return { includes: [ref, row.value] };
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return { [row.op]: [ref, Number(row.value)] } as unknown as Condition;
    default: {
      const kind = q ? COMPARE_VALUE[q.type] : 'number';
      const lit: Literal = kind === 'number' ? Number(row.value) : row.value;
      return { eq: [ref, lit] };
    }
  }
}

/** The condition the rows say. Call only when `problemsOf` is empty. */
export function conditionFromRows(root: GroupRow, byId: ReadonlyMap<string, Question>, label?: string): Condition {
  const build = (n: RowNode): Condition => {
    if (n.kind === 'leaf') return leafCondition(n, byId);
    const items = n.children.map(build);
    if (n.mode === 'all') return items.length === 1 ? items[0]! : { all: items };
    if (n.mode === 'any') return items.length === 1 ? items[0]! : { any: items };
    return { not: n.mode === 'none' ? { any: items } : { all: items } };
  };
  const c = build(root);
  const text = label?.trim();
  return text ? ({ label: text, ...c } as Condition) : c;
}

// ── a question's place in the definition ──

/** The questions a rule on `ownerId` may read: only those that come before it. */
export function earlierThan(questions: readonly Question[], ownerId: string): Question[] {
  const at = questions.findIndex((q) => q.id === ownerId);
  return at < 0 ? [...questions] : questions.slice(0, at);
}

export const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

/** An id that is not taken: `s1.vendor`, then `s1.vendor-2`, ... */
export function freshId(prefix: string, text: string, taken: ReadonlySet<string>): string {
  const base = `${prefix}${slug(text) || 'item'}`;
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}
