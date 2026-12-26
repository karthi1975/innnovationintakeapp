/**
 * A routing rule as sentences. A rule is "ask this domain when one of these conditions is true": each condition is one sentence, and
 * pressing it opens only that condition. A condition whose tests only tick answers (or ask whether something is answered) opens as
 * those ticks. Any other condition opens in the full rule builder. Nothing here rebuilds a condition from rows: a tick changes one
 * list of answers in place, so a test's own label and the order of the answers are kept, and opening and closing changes nothing.
 */
import type { Condition, Question } from '@intake/shared/definitions/types';
import { conditionFromRows, rowsFromCondition } from './conditionModel.ts';
import { describeCondition, leafSentence, type WordsContext } from './conditionWords.ts';
import { isObj, opKeys, refOf } from './conditionBasics.ts';

/** One test of a sentence whose answers can be ticked. `leaf` is its place among the condition's tests. */
export interface Tick {
  leaf: number;
  questionId: string;
  /** The answers now ticked, in the order the rule holds them. */
  answers: string[];
}

export interface RulePart {
  condition: Condition;
  /** `sentence`: ticks. `builder`: too much for a sentence, so the full builder opens. */
  kind: 'sentence' | 'builder';
  ticks: Tick[];
  /** The builder shows this condition with its meaning whole (it drops only a test's own label). */
  lossless: boolean;
}

/** The tests of a condition: a lone test, or the tests of an "all of these". Null when it is anything else. */
function testsOf(c: Condition): Condition[] | null {
  const [op] = opKeys(c);
  const body = c as unknown as Record<string, unknown>;
  if (op === 'all') {
    const list = body['all'];
    return Array.isArray(list) && list.length >= 2 && list.every((x) => isObj(x) && !['all', 'any', 'not'].includes(opKeys(x)[0] ?? '')) ? (list as Condition[]) : null;
  }
  return op !== undefined && !['any', 'not'].includes(op) ? [c] : null;
}

function tickOf(test: Condition, leaf: number, byId: ReadonlyMap<string, Question>): Tick | 'answered' | null {
  const body = test as unknown as Record<string, unknown>;
  if (opKeys(test).length !== 1) return null;
  if ('answered' in body) {
    const r = refOf(body['answered']);
    return r && !r.fact && byId.has(r.ref) ? 'answered' : null;
  }
  const arg = body['in'];
  if (!Array.isArray(arg) || arg.length !== 2 || !Array.isArray(arg[1])) return null;
  const r = refOf(arg[0]);
  const q = r && !r.fact ? byId.get(r.ref) : undefined;
  const options = new Set((q?.options ?? []).map((o) => o.id));
  const answers = arg[1] as unknown[];
  if (!r || !q || answers.length === 0 || !answers.every((a): a is string => typeof a === 'string' && options.has(a))) return null;
  return { leaf, questionId: r.ref, answers };
}

/** A condition without a test's own label, and with a group of one read as that one: the builder does both and means the same. */
const bare = (c: unknown): unknown => {
  if (Array.isArray(c)) return c.map(bare);
  if (!isObj(c)) return c;
  const out: Record<string, unknown> = Object.fromEntries(
    Object.entries(c)
      .filter(([k]) => k !== 'label')
      .map(([k, v]) => [k, bare(v)]),
  );
  for (const k of ['all', 'any']) {
    const inner = out[k];
    if (Array.isArray(inner) && inner.length === 1 && Object.keys(out).length === 1) return inner[0];
  }
  const n = out['not'];
  if (isObj(n) && Object.keys(n).length === 1) for (const k of ['all', 'any']) if (Array.isArray(n[k]) && (n[k] as unknown[]).length === 1) return { not: (n[k] as unknown[])[0] };
  return out;
};

function partOf(condition: Condition, byId: ReadonlyMap<string, Question>): RulePart {
  const tests = testsOf(condition);
  const found = tests?.map((t, i) => tickOf(t, i, byId)) ?? null;
  const rows = rowsFromCondition(condition, byId);
  const lossless = rows !== null && JSON.stringify(bare(conditionFromRows(rows, byId))) === JSON.stringify(bare(condition));
  if (found && found.every((f) => f !== null) && found.some((f) => f !== 'answered')) {
    return { condition, kind: 'sentence', ticks: found.filter((f): f is Tick => f !== 'answered' && f !== null), lossless };
  }
  return { condition, kind: 'builder', ticks: [], lossless };
}

/** The conditions of a rule, in order. A rule that is "any of these" has one per item; any other rule is one condition. */
export function splitRule(when: Condition, byId: ReadonlyMap<string, Question>): RulePart[] {
  const body = when as unknown as Record<string, unknown>;
  const list = opKeys(when)[0] === 'any' && opKeys(when).length === 1 ? body['any'] : null;
  const items = Array.isArray(list) ? (list as Condition[]) : [when];
  return items.map((c) => partOf(c, byId));
}

/** The rule from its conditions. A rule that was "any of these" stays so (with the label it had), unless one condition is left. */
export function joinRule(when: Condition, conditions: Condition[]): Condition {
  const wasAny = opKeys(when)[0] === 'any' && Array.isArray((when as unknown as Record<string, unknown>)['any']);
  if (conditions.length === 1 && (!wasAny || (when as unknown as { any: unknown[] }).any.length !== 1)) return conditions[0]!;
  return wasAny ? ({ ...when, any: conditions } as Condition) : ({ any: conditions } as Condition);
}

const inTest = (c: Condition, leaf: number): { tests: Condition[]; at: number; list: string[]; ref: unknown } | null => {
  const tests = testsOf(c);
  const test = tests?.[leaf] as unknown as { in?: [unknown, string[]] } | undefined;
  return tests && test?.in ? { tests, at: leaf, ref: test.in[0], list: test.in[1] } : null;
};

/** The answers ticked in one test of a condition. */
export function tickedAnswers(c: Condition, leaf: number): string[] {
  return inTest(c, leaf)?.list ?? [];
}

/** Tick or untick one answer of one test. A new tick goes last, so taking it off again gives back the rule as it was. */
export function toggleAnswer(c: Condition, leaf: number, answer: string, on: boolean): Condition {
  const t = inTest(c, leaf);
  if (!t) return c;
  const list = on ? (t.list.includes(answer) ? t.list : [...t.list, answer]) : t.list.filter((a) => a !== answer);
  const test = { ...(t.tests[leaf] as object), in: [t.ref, list] } as unknown as Condition;
  if (opKeys(c)[0] !== 'all') return test;
  return { ...(c as object), all: t.tests.map((x, i) => (i === leaf ? test : x)) } as unknown as Condition;
}

/** One test in words. A list of one answer reads as that answer: "is “Software”", not "is one of “Software”". */
function testSentence(t: Condition, ctx: WordsContext): string {
  const arg = (t as unknown as { in?: [unknown, unknown[]] }).in;
  return arg && Array.isArray(arg[1]) && arg[1].length === 1 ? leafSentence({ eq: [arg[0], arg[1][0]] } as unknown as Condition, ctx) : leafSentence(t, ctx);
}

/** One condition as one sentence: its tests one after another, `“A” is Yes, and “B” has been answered`. */
export function sentenceOf(c: Condition, ctx: WordsContext): string {
  const tests = testsOf(c);
  return tests ? tests.map((t) => testSentence(t, ctx)).join(', and ') : describeCondition(c, ctx);
}
