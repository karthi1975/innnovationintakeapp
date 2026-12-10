import { describe, expect, it } from 'vitest';
import { collectRefs, conditionDepth, conditionSize } from './analyze.ts';
import type { Condition } from '../../definitions/types.ts';

describe('analyze', () => {
  const c: Condition = {
    all: [{ eq: [{ answer: 'a' }, 1] }, { not: { any: [{ answered: { fact: 'f' } }, { includes: [{ answer: 'b' }, 'x'] }, { const: true }] } }],
  };
  it('size and depth', () => {
    expect(conditionSize(c)).toBe(7);
    expect(conditionDepth(c)).toBe(4);
    expect(conditionDepth({ const: true })).toBe(1);
  });
  it('collects refs', () => {
    expect(collectRefs(c)).toEqual([{ answer: 'a' }, { fact: 'f' }, { answer: 'b' }]);
  });
  it('is safe on malformed and very deep input', () => {
    expect(collectRefs({ eq: 'x' } as never)).toEqual([]);
    let d: Condition = { const: true };
    for (let i = 0; i < 100_000; i++) d = { not: d };
    expect(conditionDepth(d)).toBe(100_001);
    expect(conditionSize(d)).toBe(100_001);
  });
});
