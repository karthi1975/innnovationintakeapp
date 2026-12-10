import { describe, expect, it } from 'vitest';
import { evaluate, UNKNOWN, type ConditionContext, type Truth } from './evaluate.ts';
import type { AnswerValue, Condition } from '../../definitions/types.ts';
import { CONDITION_OPERATORS, OPERATOR_FIELD_TYPES } from '../../definitions/registries.ts';

const ctx = (answers: Record<string, AnswerValue | undefined> = {}, facts: ConditionContext['facts'] = {}): ConditionContext => ({
  answers,
  facts,
});
const T: Condition = { const: true };
const F: Condition = { const: false };
const U: Condition = { eq: [{ answer: 'missing' }, 'x'] }; // unanswered => unknown
const run = (c: Condition, x: ConditionContext = ctx()): Truth => evaluate(c, x);

describe('const and unknown fixtures', () => {
  it('const is never unknown', () => {
    expect(run(T)).toBe(true);
    expect(run(F)).toBe(false);
    expect(run(U)).toBe(UNKNOWN);
  });
});

describe('Kleene truth tables', () => {
  const vals: [string, Condition, Truth][] = [
    ['true', T, true],
    ['false', F, false],
    ['unknown', U, UNKNOWN],
  ];
  const and = (a: Truth, b: Truth): Truth => (a === false || b === false ? false : a === UNKNOWN || b === UNKNOWN ? UNKNOWN : true);
  const or = (a: Truth, b: Truth): Truth => (a === true || b === true ? true : a === UNKNOWN || b === UNKNOWN ? UNKNOWN : false);

  for (const [an, a, av] of vals) {
    it(`not ${an}`, () => {
      expect(run({ not: a })).toBe(av === UNKNOWN ? UNKNOWN : !av);
    });
    for (const [bn, b, bv] of vals) {
      it(`${an} and ${bn}`, () => expect(run({ all: [a, b] })).toBe(and(av, bv)));
      it(`${an} or ${bn}`, () => expect(run({ any: [a, b] })).toBe(or(av, bv)));
    }
  }

  it('spot checks of the ARCH wording', () => {
    expect(run({ all: [U, F] })).toBe(false);
    expect(run({ all: [U, T] })).toBe(UNKNOWN);
    expect(run({ any: [U, T] })).toBe(true);
    expect(run({ any: [U, F] })).toBe(UNKNOWN);
    expect(run({ not: U })).toBe(UNKNOWN);
  });

  it('empty all is true, empty any is false', () => {
    expect(run({ all: [] })).toBe(true);
    expect(run({ any: [] })).toBe(false);
  });
});

// Every operator against every value type: undefined, string, number, boolean, money,
// multiChoice, yesNoDescribe, person, plus facts.
const money: AnswerValue = { amount: 100, currency: 'USD' };
const multi: AnswerValue = { selected: ['a', 'b'] };
const multiEmpty: AnswerValue = { selected: [] };
const multiOther: AnswerValue = { selected: [], other: 'something' };
const ynd: AnswerValue = { value: true, describe: 'x' };
const person: AnswerValue = { displayName: 'Ada' };
const A = { answer: 'q' };

type Row = [name: string, value: AnswerValue | undefined, expected: Truth];

function table(name: string, make: (v: AnswerValue | undefined) => Condition, rows: Row[]): void {
  describe(name, () => {
    for (const [label, value, expected] of rows) {
      it(`${label} => ${String(expected)}`, () => {
        expect(run(make(value), ctx({ q: value }))).toBe(expected);
      });
    }
  });
}

describe('operators x value types', () => {
  table('eq string', () => ({ eq: [A, 'a'] }), [
    ['unanswered', undefined, UNKNOWN],
    ['blank string', '  ', UNKNOWN],
    ['equal', 'a', true],
    ['different', 'b', false],
    ['number vs string literal', 1, false],
    ['boolean', true, false],
    ['money', money, false],
    ['multiChoice', multi, UNKNOWN],
    ['yesNoDescribe', ynd, false],
    ['person', person, UNKNOWN],
  ]);
  table('eq number', () => ({ eq: [A, 100] }), [
    ['number equal', 100, true],
    ['number different', 99, false],
    ['money amount equal', money, true],
    ['string', '100', false],
    ['NaN is unanswered', Number.NaN, UNKNOWN],
    ['unanswered', undefined, UNKNOWN],
  ]);
  table('eq boolean', () => ({ eq: [A, true] }), [
    ['true', true, true],
    ['false', false, false],
    ['yesNoDescribe true', ynd, true],
    ['yesNoDescribe false', { value: false }, false],
    ['unanswered', undefined, UNKNOWN],
    ['multi', multi, UNKNOWN],
  ]);
  table('in', () => ({ in: [A, ['a', 5, true]] }), [
    ['string hit', 'a', true],
    ['string miss', 'z', false],
    ['number hit', 5, true],
    ['boolean hit', true, true],
    ['money amount hit', { amount: 5, currency: 'USD' }, true],
    ['unanswered', undefined, UNKNOWN],
    ['multi', multi, UNKNOWN],
    ['person', person, UNKNOWN],
  ]);
  table('in empty list', () => ({ in: [A, []] }), [
    ['answered', 'a', false],
    ['unanswered', undefined, UNKNOWN],
  ]);
  table('includes', () => ({ includes: [A, 'a'] }), [
    ['hit', multi, true],
    ['miss', { selected: ['z'] }, false],
    ['empty selection', multiEmpty, UNKNOWN],
    ['only other text', multiOther, false],
    ['unanswered', undefined, UNKNOWN],
    ['single choice string', 'a', UNKNOWN],
    ['number', 1, UNKNOWN],
    ['money', money, UNKNOWN],
  ]);
  for (const [op, hit, edge, miss] of [
    ['gt', 101, 100, 99],
    ['gte', 101, 100, 99],
    ['lt', 99, 100, 101],
    ['lte', 99, 100, 101],
  ] as const) {
    table(`${op} 100`, () => ({ [op]: [A, 100] }) as unknown as Condition, [
      [`number ${String(hit)}`, hit, true],
      [`number ${String(edge)}`, edge, op === 'gte' || op === 'lte'],
      [`number ${String(miss)}`, miss, false],
      ['money', { amount: hit, currency: 'USD' }, true],
      ['string', '5', UNKNOWN],
      ['boolean', true, UNKNOWN],
      ['multi', multi, UNKNOWN],
      ['yesNoDescribe', ynd, UNKNOWN],
      ['person', person, UNKNOWN],
      ['unanswered', undefined, UNKNOWN],
    ]);
  }
  table('isTrue', () => ({ isTrue: A }), [
    ['true', true, true],
    ['false', false, false],
    ['yesNoDescribe true', ynd, true],
    ['yesNoDescribe false', { value: false }, false],
    ['string', 'true', UNKNOWN],
    ['number', 1, UNKNOWN],
    ['multi', multi, UNKNOWN],
    ['unanswered', undefined, UNKNOWN],
  ]);
  table('answered', () => ({ answered: A }), [
    ['undefined', undefined, false],
    ['empty string', '', false],
    ['blank string', '   ', false],
    ['text', 'a', true],
    ['zero', 0, true],
    ['NaN', Number.NaN, false],
    ['false', false, true],
    ['money', money, true],
    ['money NaN', { amount: Number.NaN, currency: 'USD' }, false],
    ['multi with selection', multi, true],
    ['multi empty', multiEmpty, false],
    ['multi other only', multiOther, true],
    ['yesNoDescribe', { value: false }, true],
    ['person', person, true],
    ['person blank name', { displayName: ' ' }, false],
  ]);
});

describe('facts', () => {
  it('compare like answers', () => {
    const c = ctx({}, { 'routing.n': 2, flag: true, tag: 'x' });
    expect(run({ gte: [{ fact: 'routing.n' }, 2] }, c)).toBe(true);
    expect(run({ lt: [{ fact: 'routing.n' }, 2] }, c)).toBe(false);
    expect(run({ isTrue: { fact: 'flag' } }, c)).toBe(true);
    expect(run({ eq: [{ fact: 'tag' }, 'x'] }, c)).toBe(true);
    expect(run({ in: [{ fact: 'tag' }, ['y', 'x']] }, c)).toBe(true);
    expect(run({ answered: { fact: 'flag' } }, c)).toBe(true);
  });
  it('unknown fact gives unknown, answered gives false', () => {
    expect(run({ gte: [{ fact: 'nope' }, 2] })).toBe(UNKNOWN);
    expect(run({ answered: { fact: 'nope' } })).toBe(false);
  });
  it('includes on a fact is unknown', () => {
    expect(run({ includes: [{ fact: 'tag' }, 'x'] }, ctx({}, { tag: 'x' }))).toBe(UNKNOWN);
  });
});

describe('answered is never unknown', () => {
  it('over every context shape', () => {
    const values: (AnswerValue | undefined)[] = [undefined, '', 'a', 0, Number.NaN, true, money, multi, multiEmpty, ynd, person];
    for (const v of values) {
      for (const ref of [A, { fact: 'q' }, {} as never]) {
        const r = run({ answered: ref }, ctx({ q: v }, { q: v as never }));
        expect(typeof r).toBe('boolean');
      }
    }
  });
});

describe('totality and hardening', () => {
  it('malformed nodes are unknown, never thrown', () => {
    const bad: unknown[] = [
      null,
      undefined,
      5,
      'x',
      {},
      { foo: 1 },
      { eq: 'nope' },
      { eq: [] },
      { eq: [{ answer: 'q' }] },
      { all: 'nope' },
      { all: [null] },
      { not: null },
      { gt: [{ answer: 'q' }, 'x'] },
      { gt: [{ answer: 'q' }, Number.NaN] },
      { in: [{ answer: 'q' }, 'x'] },
      { includes: [{ answer: 'q' }, 5] },
      { const: 'yes' },
      { all: [], any: [] },
    ];
    for (const b of bad) {
      const r = run(b as Condition, ctx({ q: 5 }));
      expect([true, false, UNKNOWN]).toContain(r);
    }
    expect(run({ eq: 'nope' } as never)).toBe(UNKNOWN);
    expect(run({ foo: 1 } as never)).toBe(UNKNOWN);
    expect(run({ all: [], any: [] } as never)).toBe(UNKNOWN);
  });

  it('prototype keys are not answers', () => {
    expect(run({ answered: { answer: 'constructor' } })).toBe(false);
    expect(run({ answered: { answer: '__proto__' } })).toBe(false);
    expect(run({ eq: [{ fact: 'toString' }, 'x'] })).toBe(UNKNOWN);
  });

  it('extremely deep input does not overflow the stack', () => {
    let c: Condition = T;
    for (let i = 0; i < 50_000; i++) c = { not: c };
    expect(run(c)).toBe(UNKNOWN);
  });

  it('the label does not change the result', () => {
    expect(run({ label: 'why', const: true })).toBe(true);
  });
});

describe('registries agree with the evaluator', () => {
  it('every operator in the registry is handled (none falls through to invalid)', () => {
    const sample: Record<string, Condition> = {
      all: { all: [T] },
      any: { any: [T] },
      not: { not: F },
      eq: { eq: [A, 1] },
      in: { in: [A, [1]] },
      includes: { includes: [A, 'a'] },
      gt: { gt: [A, 0] },
      gte: { gte: [A, 1] },
      lt: { lt: [A, 2] },
      lte: { lte: [A, 1] },
      answered: { answered: A },
      isTrue: { isTrue: A },
      const: T,
    };
    for (const op of CONDITION_OPERATORS) expect(sample[op], op).toBeDefined();
    expect(run(sample['gte']!, ctx({ q: 1 }))).toBe(true);
    expect(Object.keys(OPERATOR_FIELD_TYPES).length).toBe(9);
  });
});
