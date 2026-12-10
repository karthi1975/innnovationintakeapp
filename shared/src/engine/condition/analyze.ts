// Static helpers over the condition AST, for the linter (T03), editor and tests.
// Total like the evaluator: malformed nodes are skipped, never thrown on.
import type { Condition, Ref } from '../../definitions/types.ts';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function children(node: unknown): unknown[] {
  if (!isObj(node)) return [];
  if (Array.isArray(node['all'])) return node['all'];
  if (Array.isArray(node['any'])) return node['any'];
  if ('not' in node) return [node['not']];
  return [];
}

/** Number of nodes. Iterative, so it is safe on hostile input. */
export function conditionSize(cond: Condition): number {
  let n = 0;
  const stack: unknown[] = [cond];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!isObj(node)) continue;
    n += 1;
    stack.push(...children(node));
  }
  return n;
}

/** Depth of the tree; a lone leaf has depth 1. Iterative. */
export function conditionDepth(cond: Condition): number {
  let max = 0;
  const stack: [unknown, number][] = [[cond, 1]];
  while (stack.length > 0) {
    const [node, d] = stack.pop()!;
    if (!isObj(node)) continue;
    max = Math.max(max, d);
    for (const c of children(node)) stack.push([c, d + 1]);
  }
  return max;
}

const REF_OPS = ['eq', 'in', 'includes', 'gt', 'gte', 'lt', 'lte'] as const;

/** Every ref a condition reads, in document order, duplicates kept. */
export function collectRefs(cond: Condition): Ref[] {
  const refs: Ref[] = [];
  const visit = (node: unknown): void => {
    if (!isObj(node)) return;
    for (const c of children(node)) visit(c);
    for (const op of REF_OPS) {
      const arg = node[op];
      if (Array.isArray(arg) && isRef(arg[0])) refs.push(arg[0]);
    }
    for (const op of ['answered', 'isTrue'] as const) if (isRef(node[op])) refs.push(node[op]);
  };
  // Recursion depth is bounded by the caller's tree; use conditionDepth first on untrusted input.
  visit(cond);
  return refs;
}

function isRef(v: unknown): v is Ref {
  return isObj(v) && (typeof v['answer'] === 'string' || typeof v['fact'] === 'string');
}
