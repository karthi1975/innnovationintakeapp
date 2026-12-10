// Three-valued, total condition evaluator (ARCH "Condition semantics", ADR-2).
//
// - Result is true | false | 'unknown'. Kleene logic for all/any/not.
// - `answered` is never unknown. A comparison against an unanswered ref is unknown.
// - A comparison whose operand type cannot be compared (e.g. gt on a string answer, includes on a
//   fact) is unknown, not false: the definition is wrong and "cannot decide" is the safe answer
//   (the linter rejects these statically).
// - Total: malformed JSON nodes and over-deep trees give unknown; nothing here throws.
// - No recursion through references: cost is O(nodes), depth is capped at MAX_CONDITION_DEPTH.
import type { AnswerValue, Condition, Literal, Ref } from '../../definitions/types.ts';

export const UNKNOWN = 'unknown' as const;
export type Truth = boolean | typeof UNKNOWN;

/** Trees deeper than this evaluate to unknown (guards the call stack against hostile JSON). */
export const MAX_CONDITION_DEPTH = 64;

export interface ConditionContext {
  /** Effective answers: hidden or unconfirmed questions are simply absent. */
  readonly answers: Readonly<Record<string, AnswerValue | undefined>>;
  /** Derived facts (e.g. 'routing.otherDomainsRouted'). */
  readonly facts?: Readonly<Record<string, Literal | undefined>>;
}

export type LeafOperator = 'eq' | 'in' | 'includes' | 'gt' | 'gte' | 'lt' | 'lte' | 'answered' | 'isTrue' | 'const' | 'invalid';

/** A leaf that decided (or failed to decide) a condition. */
export interface ExplainLeaf {
  op: LeafOperator;
  ref?: Ref;
  /** The literal(s) the ref was compared with. */
  operand?: unknown;
  /** The value found for the ref, if any. */
  actual?: unknown;
  result: Truth;
  /** The leaf's own label, if the admin wrote one. */
  label?: string;
  /** Labels of the enclosing nodes, outermost first. */
  path: string[];
}

export interface Explanation {
  result: Truth;
  leaves: ExplainLeaf[];
}

export function evaluate(cond: Condition, ctx: ConditionContext): Truth {
  return run(cond, ctx, 0, null, []);
}

export function explain(cond: Condition, ctx: ConditionContext): Explanation {
  const leaves: ExplainLeaf[] = [];
  const result = run(cond, ctx, 0, leaves, []);
  return { result, leaves };
}

// ── value helpers ──

const has = (o: object, k: string): boolean => Object.hasOwn(o, k);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nonBlank = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function resolve(ref: unknown, ctx: ConditionContext): unknown {
  if (!isObj(ref)) return undefined;
  if (typeof ref['answer'] === 'string') {
    const a = ctx.answers;
    return isObj(a) && has(a, ref['answer']) ? a[ref['answer']] : undefined;
  }
  if (typeof ref['fact'] === 'string') {
    const f = ctx.facts;
    return isObj(f) && has(f, ref['fact']) ? f[ref['fact']] : undefined;
  }
  return undefined;
}

function isAnswered(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'boolean') return true;
  if (!isObj(v)) return false;
  if ('amount' in v) return finite(v['amount']);
  if ('selected' in v) {
    return (Array.isArray(v['selected']) && v['selected'].length > 0) || nonBlank(v['other']);
  }
  if ('value' in v) return typeof v['value'] === 'boolean';
  if ('displayName' in v) return nonBlank(v['displayName']);
  return false;
}

/** The comparable scalar of an answer: text, number, boolean, money amount, yes/no value. */
function scalar(v: unknown): Literal | undefined {
  if (typeof v === 'string') return v.trim() === '' ? undefined : v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'boolean') return v;
  if (isObj(v)) {
    if ('amount' in v) return finite(v['amount']) ? v['amount'] : undefined;
    if ('value' in v && !('selected' in v)) return typeof v['value'] === 'boolean' ? v['value'] : undefined;
  }
  return undefined;
}

const numeric = (v: unknown): number | undefined => {
  const s = scalar(v);
  return typeof s === 'number' ? s : undefined;
};

const isLiteral = (v: unknown): v is Literal => typeof v === 'string' || typeof v === 'boolean' || finite(v);

// ── evaluation ──

const COMPARE = {
  gt: (a: number, b: number) => a > b,
  gte: (a: number, b: number) => a >= b,
  lt: (a: number, b: number) => a < b,
  lte: (a: number, b: number) => a <= b,
} as const;

const OPERATOR_KEYS = ['all', 'any', 'not', 'eq', 'in', 'includes', 'gt', 'gte', 'lt', 'lte', 'answered', 'isTrue', 'const'] as const;

function run(node: unknown, ctx: ConditionContext, depth: number, out: ExplainLeaf[] | null, path: string[]): Truth {
  const label = isObj(node) && nonBlank(node['label']) ? node['label'] : undefined;
  const leaf = (l: Omit<ExplainLeaf, 'path' | 'label'>): Truth => {
    if (out) out.push({ ...l, ...(label === undefined ? {} : { label }), path });
    return l.result;
  };
  if (depth > MAX_CONDITION_DEPTH || !isObj(node)) return leaf({ op: 'invalid', result: UNKNOWN });

  const present = OPERATOR_KEYS.filter((k) => has(node, k));
  const op = present[0];
  if (present.length !== 1 || op === undefined) return leaf({ op: 'invalid', result: UNKNOWN });
  const arg = node[op];
  const inner = label === undefined ? path : [...path, label];

  switch (op) {
    case 'const':
      return typeof arg === 'boolean' ? leaf({ op, result: arg }) : leaf({ op: 'invalid', result: UNKNOWN });
    case 'not': {
      const sub = out ? [] : null;
      const r = run(arg, ctx, depth + 1, sub, inner);
      if (out && sub) out.push(...sub);
      return r === UNKNOWN ? UNKNOWN : !r;
    }
    case 'all':
    case 'any':
      return combine(op, arg, ctx, depth, out, inner, leaf);
    case 'answered': {
      const actual = resolve(arg, ctx);
      return leaf({ op, ...(isObj(arg) ? { ref: arg as Ref } : {}), actual, result: isAnswered(actual) });
    }
    default:
      return compare(op, arg, ctx, leaf);
  }
}

function combine(
  op: 'all' | 'any',
  arg: unknown,
  ctx: ConditionContext,
  depth: number,
  out: ExplainLeaf[] | null,
  path: string[],
  leaf: (l: Omit<ExplainLeaf, 'path' | 'label'>) => Truth,
): Truth {
  if (!Array.isArray(arg)) return leaf({ op: 'invalid', result: UNKNOWN });
  const decisive = op === 'all' ? false : true; // the value that settles the combinator
  const subs: { r: Truth; leaves: ExplainLeaf[] | null }[] = [];
  let sawDecisive = false;
  let sawUnknown = false;
  for (const child of arg) {
    const leaves = out ? [] : null;
    const r = run(child, ctx, depth + 1, leaves, path);
    subs.push({ r, leaves });
    if (r === decisive) {
      sawDecisive = true;
      if (!out) break; // short-circuit: the result cannot change
    } else if (r === UNKNOWN) sawUnknown = true;
  }
  const result: Truth = sawDecisive ? decisive : sawUnknown ? UNKNOWN : !decisive;
  if (out) {
    // Deciding leaves: those of the children that equal the result (decisive or unknown ones);
    // when every child agrees with the default result, all of them.
    for (const s of subs) if (s.r === result && s.leaves) out.push(...s.leaves);
  }
  return result;
}

function compare(
  op: Exclude<(typeof OPERATOR_KEYS)[number], 'all' | 'any' | 'not' | 'const' | 'answered'>,
  arg: unknown,
  ctx: ConditionContext,
  leaf: (l: Omit<ExplainLeaf, 'path' | 'label'>) => Truth,
): Truth {
  if (op === 'isTrue') {
    const actual = resolve(arg, ctx);
    const s = scalar(actual);
    return leaf({
      op,
      ...(isObj(arg) ? { ref: arg as Ref } : {}),
      actual,
      result: typeof s === 'boolean' ? s : UNKNOWN,
    });
  }
  if (!Array.isArray(arg) || arg.length !== 2) return leaf({ op: 'invalid', result: UNKNOWN });
  const [ref, operand] = arg as [unknown, unknown];
  const actual = resolve(ref, ctx);
  const base = { op, ...(isObj(ref) ? { ref: ref as Ref } : {}), operand, actual };
  return leaf({ ...base, result: decide(op, actual, operand) });
}

function decide(op: string, actual: unknown, operand: unknown): Truth {
  if (!isAnswered(actual)) return UNKNOWN;
  switch (op) {
    case 'eq': {
      const s = scalar(actual);
      return s === undefined || !isLiteral(operand) ? UNKNOWN : s === operand;
    }
    case 'in': {
      const s = scalar(actual);
      return s === undefined || !Array.isArray(operand) ? UNKNOWN : operand.some((o) => isLiteral(o) && o === s);
    }
    case 'includes': {
      if (!isObj(actual) || !Array.isArray(actual['selected']) || typeof operand !== 'string') return UNKNOWN;
      return actual['selected'].includes(operand);
    }
    default: {
      const cmp = COMPARE[op as keyof typeof COMPARE];
      const n = numeric(actual);
      return cmp === undefined || n === undefined || !finite(operand) ? UNKNOWN : cmp(n, operand);
    }
  }
}
