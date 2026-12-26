// "When it applies" of an IT domain requirement is a condition like any other: one that can never hold takes a sign-off gate away without a word.
import { describe, expect, it } from 'vitest';
import type { Condition, Definition } from '../definitions/types.ts';
import { doorBase } from './doorFixtures.ts';
import { lintDefinition } from './lint.ts';

const withWhen = (when: unknown, status: 'active' | 'inactive' = 'active'): Definition => {
  const d = doorBase();
  const r = d.doorRequirements!.find((x) => x.id === 'r.q')!;
  r.status = status;
  r.settings.appliesWhen = when as Condition;
  return d;
};
const found = (d: Definition) => lintDefinition(d).errors.map((e) => [e.rule, e.path, e.entity?.id]);
const path = 'doorRequirements[0].settings.appliesWhen';

describe('the condition of an IT domain requirement', () => {
  it.each([
    ['an answer that is not an option', { eq: [{ answer: 'q.kind' }, 'opt.gone'] }, 'unknown-option', '.eq'],
    ['a question that does not exist', { isTrue: { answer: 'q.gone' } }, 'unknown-question', '.isTrue'],
    ['a comparison the question type has not', { gt: [{ answer: 'q.name' }, 3] }, 'condition-type-mismatch', '.gt'],
    ['an unknown way to compare', { near: [{ answer: 'q.cost' }, 3] }, 'unknown-operator', ''],
  ])('reports %s', (_name, when, rule, at) => {
    expect(found(withWhen(when))).toEqual([[rule, path + at, 'r.q']]);
  });

  it('accepts "always", a sound condition, one on a routing count, and one on a question of the domain', () => {
    for (const when of ['always', { eq: [{ answer: 'q.kind' }, 'opt.a'] }, { gt: [{ fact: 'routing.count' }, 1] }, { answered: { answer: 'dq.a' } }]) {
      expect(lintDefinition(withWhen(when))).toEqual({ errors: [], warnings: [] });
    }
  });

  it('leaves a requirement that is switched off alone: it holds nothing up', () => {
    expect(lintDefinition(withWhen({ isTrue: { answer: 'q.gone' } }, 'inactive')).errors).toEqual([]);
  });
});
