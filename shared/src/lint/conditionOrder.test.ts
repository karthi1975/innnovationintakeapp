// The linter judges "earlier" by the order the engine works the questions out in, so a published rule can never hide a question for ever.
import { describe, expect, it } from 'vitest';
import type { Definition } from '../definitions/types.ts';
import { isQuestionVisible, isRequired, resolveVisibility } from '../engine/answers/effective.ts';
import { lintDefinition } from './lint.ts';
import { minimalDefinition } from './minimalDefinition.ts';

const q = (d: Definition, id: string) => d.questions.find((x) => x.id === id)!;

/** `q.new` was added last (as the editor adds it) but sits in the first section, before `q.fact`, which is in the second. */
function addedLast(): Definition {
  const d = minimalDefinition();
  d.sections.push({ id: 's2', title: 'Facts', order: 2 });
  q(d, 'q.fact').sectionId = 's2';
  d.questions.push({ id: 'q.new', sectionId: 's1', label: 'Is it new to us?', type: 'yesNo', groups: [1] });
  d.views[0]!.questionIds.push('q.new');
  return d;
}
const rules = (issues: { rule: string }[]) => issues.map((i) => i.rule);

describe('the order conditions are checked in', () => {
  it('refuses a visibility rule the engine can never meet, whatever the sections say', () => {
    const d = addedLast();
    q(d, 'q.fact').visibleWhen = { isTrue: { answer: 'q.new' } };
    expect(isQuestionVisible(d, { 'q.new': true }, 'q.fact')).toBe(false);
    const errors = lintDefinition(d).errors;
    expect(rules(errors)).toEqual(['condition-forward-reference']);
    expect(errors[0]!.message).toContain('Move');
  });

  it('accepts the same rule once the question is moved before the one it controls', () => {
    const d = addedLast();
    q(d, 'q.fact').visibleWhen = { isTrue: { answer: 'q.new' } };
    d.questions.unshift(d.questions.pop()!);
    expect(isQuestionVisible(d, { 'q.new': true }, 'q.fact')).toBe(true);
    expect(lintDefinition(d)).toEqual({ errors: [], warnings: [] });
  });

  it('accepts a visibility rule on a question listed earlier but in a later section: the engine reads it', () => {
    const d = addedLast();
    q(d, 'q.new').visibleWhen = { isTrue: { answer: 'q.fact' } };
    expect(isQuestionVisible(d, { 'q.fact': true }, 'q.new')).toBe(true);
    expect(lintDefinition(d)).toEqual({ errors: [], warnings: [] });
  });

  it('only warns when "required" reads a later question, because the engine still works it out', () => {
    const d = addedLast();
    q(d, 'q.fact').required = { isTrue: { answer: 'q.new' } };
    expect(isRequired(q(d, 'q.fact'), resolveVisibility(d, { 'q.new': true }).answers)).toBe(true);
    const r = lintDefinition(d);
    expect(r.errors).toEqual([]);
    expect(rules(r.warnings)).toEqual(['required-reads-later']);
  });

  it('still refuses a question that depends on its own answer, in both rules', () => {
    for (const set of [
      (d: Definition) => void (q(d, 'q.fact').visibleWhen = { isTrue: { answer: 'q.fact' } }),
      (d: Definition) => void (q(d, 'q.fact').required = { isTrue: { answer: 'q.fact' } }),
    ]) {
      const d = minimalDefinition();
      set(d);
      expect(rules(lintDefinition(d).errors)).toEqual(['condition-forward-reference']);
    }
  });
});
