// A comparison is only useful when some answer can meet it: a value of the wrong kind is an error, a value no answer can reach is a warning.
import { describe, expect, it } from 'vitest';
import type { Condition, Definition } from '../definitions/types.ts';
import { evaluate } from '../engine/condition/evaluate.ts';
import { lintDefinition } from './lint.ts';
import { minimalDefinition } from './minimalDefinition.ts';

const base = (): Definition => {
  const d = minimalDefinition();
  d.questions.splice(
    6,
    0,
    { id: 'q.when', sectionId: 's1', label: 'When does it start?', type: 'date', groups: [1] },
    { id: 'q.users', sectionId: 's1', label: 'How many people?', type: 'number', groups: [1], constraints: { min: 1, max: 100 } },
  );
  d.views[1]!.questionIds.push('q.when', 'q.users');
  return d;
};
/** The condition on `q.detail`, which comes after every other question. */
const lintOf = (when: unknown) => {
  const d = base();
  d.questions.find((q) => q.id === 'q.detail')!.visibleWhen = when as Condition;
  const r = lintDefinition(d);
  return { errors: r.errors.map((i) => i.rule), warnings: r.warnings.map((i) => i.rule) };
};
const clean = { errors: [], warnings: [] };
const wrongKind = { errors: ['condition-type-mismatch'], warnings: [] };
const never = { errors: [], warnings: ['condition-never-met'] };
const a = (id: string) => ({ answer: id });

describe('a value of the wrong kind is an error', () => {
  it.each([
    ['a word against yes or no', { eq: [a('q.flag'), 'yes'] }],
    ['a word against a number', { eq: [a('q.users'), '5'] }],
    ['a word against an amount', { gt: [a('q.cost'), '5000'] }],
    ['a number against text', { eq: [a('q.name'), 5] }],
    ['a list with one word against a number', { in: [a('q.users'), [5, 'six']] }],
    ['"one of" with one value in place of a list', { in: [a('q.kind'), 'opt.a'] }],
    ['a word inside a negation', { not: { eq: [a('q.flag'), 'yes'] } }],
  ])('%s', (_n, when) => {
    expect(lintOf(when)).toEqual(wrongKind);
  });

  it('a routing count is a number too', () => {
    const d = base();
    d.workflow.transitions[0]!.requires.push({ condition: { eq: [{ fact: 'routing.count' }, 'two'] } }, { condition: { isTrue: { fact: 'routing.count' } } });
    expect(lintDefinition(d).errors.map((e) => e.rule)).toEqual(['condition-type-mismatch', 'condition-type-mismatch']);
  });
});

describe('a sound comparison that no answer can meet is a warning', () => {
  it.each([
    ['an "any" with nothing in it', { any: [] }],
    ['an "any" with nothing in it, deeper', { all: [{ isTrue: a('q.flag') }, { any: [] }] }],
    ['"one of" an empty list', { in: [a('q.kind'), []] }],
    ['above the largest answer', { gt: [a('q.users'), 100] }],
    ['at least more than the largest answer', { gte: [a('q.users'), 101] }],
    ['below the smallest answer', { lt: [a('q.users'), 1] }],
    ['at most less than the smallest answer', { lte: [a('q.users'), 0] }],
    ['equal to a number outside the limits', { eq: [a('q.users'), 0] }],
    ['an amount below nothing', { lt: [a('q.cost'), 0] }],
    ['a date that is not on the calendar', { eq: [a('q.when'), '2026-02-30'] }],
    ['empty text', { eq: [a('q.name'), ' '] }],
  ])('%s', (_n, when) => {
    expect(lintOf(when)).toEqual(never);
  });

  it('a required question shown by an empty "any" can never be answered, which was already an error for "never"', () => {
    const d = base();
    const detail = d.questions.find((q) => q.id === 'q.detail')!;
    detail.required = true;
    detail.visibleWhen = { any: [] };
    expect(evaluate(detail.visibleWhen, { answers: {} })).toBe(false);
    expect(lintDefinition(d).errors.map((e) => e.rule)).toEqual(['required-never-visible']);
  });
});

describe('what some answer can meet stays clean', () => {
  it.each([
    { eq: [a('q.flag'), false] },
    { eq: [a('q.cost'), 5000] },
    { eq: [a('q.name'), 'Portal'] },
    { eq: [a('q.when'), '2026-03-31'] },
    { in: [a('q.users'), [5, 500]] },
    { gt: [a('q.users'), 99] },
    { gte: [a('q.users'), 100] },
    { lt: [a('q.users'), 2] },
    { lte: [a('q.users'), 1] },
    { gte: [a('q.cost'), 0] },
    { all: [] },
    { const: false },
  ])('%j', (when) => {
    expect(lintOf(when)).toEqual(clean);
  });
});
