import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { evaluate, explain, UNKNOWN, type ConditionContext, type Truth } from './evaluate.ts';
import { conditionDepth } from './analyze.ts';
import type { AnswerValue, Condition, Ref } from '../../definitions/types.ts';

const ids = ['a', 'b', 'c', 'constructor'];
const ref: fc.Arbitrary<Ref> = fc.oneof(
  fc.constantFrom(...ids).map((answer) => ({ answer })),
  fc.constantFrom('f', 'g', 'toString').map((fact) => ({ fact })),
);
const literal = fc.oneof(fc.string({ maxLength: 3 }), fc.double({ noNaN: false }), fc.boolean());
const leaf: fc.Arbitrary<Condition> = fc.oneof(
  fc.tuple(ref, literal).map(([r, l]) => ({ eq: [r, l] }) as Condition),
  fc.tuple(ref, fc.array(literal, { maxLength: 3 })).map(([r, l]) => ({ in: [r, l] }) as Condition),
  fc.tuple(ref, fc.string({ maxLength: 2 })).map(([r, l]) => ({ includes: [r, l] }) as Condition),
  fc.tuple(fc.constantFrom('gt', 'gte', 'lt', 'lte'), ref, fc.double()).map(([op, r, n]) => ({ [op]: [r, n] }) as unknown as Condition),
  ref.map((r) => ({ answered: r })),
  ref.map((r) => ({ isTrue: r })),
  fc.boolean().map((b) => ({ const: b })),
);
// depth: fc.letrec bounded by maxDepth 8 total (leaf = depth 1, so up to 7 combinator levels).
const { cond } = fc.letrec<{ cond: Condition }>((tie) => ({
  cond: fc.oneof(
    { depthSize: 'small', maxDepth: 7 },
    leaf,
    fc.array(tie('cond'), { maxLength: 3 }).map((all) => ({ all })),
    fc.array(tie('cond'), { maxLength: 3 }).map((any) => ({ any })),
    tie('cond').map((not) => ({ not })),
  ),
}));

const answer: fc.Arbitrary<AnswerValue | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.string({ maxLength: 3 }),
  fc.double({ noNaN: false }),
  fc.boolean(),
  fc.double().map((amount) => ({ amount, currency: 'USD' as const })),
  fc.array(fc.string({ maxLength: 2 }), { maxLength: 3 }).map((selected) => ({ selected })),
  fc.boolean().map((value) => ({ value })),
  fc.string({ maxLength: 3 }).map((displayName) => ({ displayName })),
);
const context: fc.Arbitrary<ConditionContext> = fc.record({
  answers: fc.dictionary(fc.constantFrom(...ids), answer),
  facts: fc.dictionary(fc.constantFrom('f', 'g'), fc.oneof(fc.string({ maxLength: 2 }), fc.double(), fc.boolean())),
});

const valid = (r: Truth): boolean => r === true || r === false || r === UNKNOWN;
const neg = (r: Truth): Truth => (r === UNKNOWN ? UNKNOWN : !r);

describe('property: totality', () => {
  it('random ASTs up to depth 8 always return a value and never throw', () => {
    fc.assert(
      fc.property(cond, context, (c, x) => {
        expect(conditionDepth(c)).toBeLessThanOrEqual(8);
        expect(valid(evaluate(c, x))).toBe(true);
        const e = explain(c, x);
        expect(e.result).toBe(evaluate(c, x));
        expect(e.leaves.every((l) => valid(l.result))).toBe(true);
      }),
      { numRuns: 2000 },
    );
  });

  it('arbitrary JSON as a condition never throws', () => {
    fc.assert(
      fc.property(fc.anything(), context, (c, x) => {
        expect(valid(evaluate(c as Condition, x))).toBe(true);
        expect(valid(explain(c as Condition, x).result)).toBe(true);
      }),
      { numRuns: 1000 },
    );
  });

  it('Kleene laws: double negation, de Morgan, commutativity', () => {
    fc.assert(
      fc.property(cond, cond, context, (a, b, x) => {
        expect(evaluate({ not: { not: a } }, x)).toBe(evaluate(a, x));
        expect(evaluate({ not: { all: [a, b] } }, x)).toBe(evaluate({ any: [{ not: a }, { not: b }] }, x));
        expect(evaluate({ all: [a, b] }, x)).toBe(evaluate({ all: [b, a] }, x));
        expect(evaluate({ any: [a, b] }, x)).toBe(evaluate({ any: [b, a] }, x));
        expect(evaluate({ not: a }, x)).toBe(neg(evaluate(a, x)));
      }),
      { numRuns: 1000 },
    );
  });

  it('answered is never unknown', () => {
    fc.assert(
      fc.property(ref, context, (r, x) => typeof evaluate({ answered: r }, x) === 'boolean'),
    );
  });

  it('deciding leaves are never empty for a non-empty tree whose leaves exist', () => {
    fc.assert(
      fc.property(leaf, context, (c, x) => explain(c, x).leaves.length === 1),
    );
  });
});
