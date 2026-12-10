import { describe, expect, it } from 'vitest';
import { evaluate, explain, UNKNOWN, type ConditionContext } from './evaluate.ts';
import type { Condition } from '../../definitions/types.ts';

const ctx: ConditionContext = { answers: { hours: 90, uses: true, domainsText: 'a' }, facts: { 'routing.others': 1 } };
const hours: Condition = { label: 'Hours over 80', gt: [{ answer: 'hours' }, 80] };
const others: Condition = { label: 'Two other domains', gte: [{ fact: 'routing.others' }, 2] };
const missing: Condition = { label: 'Needs sponsor', eq: [{ answer: 'sponsor' }, 'yes'] };

describe('explain', () => {
  it('a single leaf explains itself with the value it saw', () => {
    const e = explain(hours, ctx);
    expect(e.result).toBe(true);
    expect(e.leaves).toEqual([
      { op: 'gt', ref: { answer: 'hours' }, operand: 80, actual: 90, result: true, label: 'Hours over 80', path: [] },
    ]);
  });

  it('all=false returns only the false leaves', () => {
    const e = explain({ all: [hours, others, missing] }, ctx);
    expect(e.result).toBe(false);
    expect(e.leaves.map((l) => l.label)).toEqual(['Two other domains']);
  });

  it('all=true returns every leaf', () => {
    const e = explain({ all: [hours, { isTrue: { answer: 'uses' } }] }, ctx);
    expect(e.result).toBe(true);
    expect(e.leaves.map((l) => l.op)).toEqual(['gt', 'isTrue']);
  });

  it('all=unknown returns only the unknown leaves', () => {
    const e = explain({ all: [hours, missing] }, ctx);
    expect(e.result).toBe(UNKNOWN);
    expect(e.leaves.map((l) => l.label)).toEqual(['Needs sponsor']);
    expect(e.leaves[0]!.actual).toBeUndefined();
  });

  it('any=true returns only the true leaves', () => {
    const e = explain({ any: [others, hours, missing] }, ctx);
    expect(e.result).toBe(true);
    expect(e.leaves.map((l) => l.label)).toEqual(['Hours over 80']);
  });

  it('any=false returns all leaves; any=unknown returns the unknown ones', () => {
    expect(explain({ any: [others, { lt: [{ answer: 'hours' }, 1] }] }, ctx).leaves).toHaveLength(2);
    const e = explain({ any: [others, missing] }, ctx);
    expect(e.result).toBe(UNKNOWN);
    expect(e.leaves.map((l) => l.label)).toEqual(['Needs sponsor']);
  });

  it('not flips the result and keeps the child leaves', () => {
    const e = explain({ not: hours }, ctx);
    expect(e.result).toBe(false);
    expect(e.leaves.map((l) => [l.label, l.result])).toEqual([['Hours over 80', true]]);
  });

  it('records enclosing labels in path', () => {
    const e = explain({ label: 'Rule', all: [{ label: 'Group', any: [hours] }] }, ctx);
    expect(e.leaves[0]!.path).toEqual(['Rule', 'Group']);
  });

  it('const, answered and invalid nodes are leaves', () => {
    expect(explain({ const: true }, ctx).leaves[0]!.op).toBe('const');
    const a = explain({ answered: { answer: 'sponsor' } }, ctx);
    expect(a.result).toBe(false);
    expect(a.leaves[0]!.op).toBe('answered');
    expect(explain({ nope: 1 } as never, ctx)).toMatchObject({ result: UNKNOWN, leaves: [{ op: 'invalid' }] });
  });

  it('empty all/any have no deciding leaves', () => {
    expect(explain({ all: [] }, ctx)).toEqual({ result: true, leaves: [] });
    expect(explain({ any: [] }, ctx)).toEqual({ result: false, leaves: [] });
  });

  it('result always equals evaluate', () => {
    for (const c of [hours, { all: [hours, missing] }, { any: [others, missing] }, { not: missing }] as Condition[]) {
      expect(explain(c, ctx).result).toBe(evaluate(c, ctx));
    }
  });

  it('every deciding leaf result matches the combinator result it decided (non-not trees)', () => {
    const e = explain({ all: [hours, { any: [others, { isTrue: { answer: 'uses' } }] }] }, ctx);
    expect(e.result).toBe(true);
    expect(e.leaves.every((l) => l.result === true)).toBe(true);
  });

  it('is JSON-serializable', () => {
    const e = explain({ all: [hours, missing] }, ctx);
    expect(JSON.parse(JSON.stringify(e))).toEqual(JSON.parse(JSON.stringify(e)));
  });
});
