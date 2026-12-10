import { FIELD_TYPES } from '@intake/shared/definitions/registries';
import type { Condition, Question } from '@intake/shared/definitions/types';
import { evaluate, explain } from '@intake/shared/engine/condition/index';
import { lintDefinition } from '@intake/shared/lint/index';
import { describe, expect, it } from 'vitest';
import { innovationDefinition } from '../../test/fakeAdminApi.ts';
import {
  conditionFromRows,
  describeCondition,
  earlierThan,
  emptyLeaf,
  explainLeafText,
  freshId,
  operatorsFor,
  problemsOf,
  rowsFromCondition,
  type GroupRow,
  type LeafRow,
} from './conditionModel.ts';

const def = innovationDefinition();
const byId = new Map(def.questions.map((q) => [q.id, q] as const));
const none = new Map<string, string>();
const ctx = { questions: byId };
const sample = (type: Question['type']): Question => ({ id: `t.${type}`, sectionId: 's1', label: `A ${type} question`, type, groups: [1], ...(type === 'singleChoice' || type === 'multiChoice' ? { options: [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }] } : {}) });

describe('operators offered for each field type (Constraints)', () => {
  it('offers only what the shared operator table allows for the type', () => {
    expect(operatorsFor(sample('yesNo')).map((o) => o.label)).toEqual(['is Yes', 'is No', 'has been answered']);
    expect(operatorsFor(sample('singleChoice')).map((o) => o.label)).toEqual(['is', 'is one of', 'has been answered']);
    expect(operatorsFor(sample('multiChoice')).map((o) => o.label)).toEqual(['includes', 'has been answered']);
    expect(operatorsFor(sample('number')).map((o) => o.label)).toEqual(['is exactly', 'is more than', 'is at least', 'is less than', 'is at most', 'has been answered']);
    expect(operatorsFor(sample('money')).map((o) => o.id)).toContain('gt');
    expect(operatorsFor(sample('longText')).map((o) => o.label)).toEqual(['has been answered']);
    expect(operatorsFor(sample('person')).map((o) => o.label)).toEqual(['has been answered']);
    expect(operatorsFor(sample('shortText')).map((o) => o.id)).not.toContain('gt');
  });

  it('every operator offered for every type makes a condition the shared linter accepts', () => {
    for (const type of FIELD_TYPES) {
      const q = sample(type);
      const owner: Question = { id: 'z.owner', sectionId: 's1', label: 'Owner question', type: 'shortText', groups: [1] };
      for (const op of operatorsFor(q)) {
        const value = op.value === 'option' ? 'a' : op.value === 'options' ? 'a\nb' : op.value === 'number' ? '5' : op.value === 'date' ? '2026-01-01' : op.value === 'text' ? 'x' : '';
        const row: LeafRow = { ...emptyLeaf(), ref: q.id, op: op.id, value };
        const local = new Map([[q.id, q]]);
        expect(problemsOf({ kind: 'group', key: 'g', mode: 'all', children: [row] }, local, none).size, `${type} ${op.id}`).toBe(0);
        const cond = conditionFromRows({ kind: 'group', key: 'g', mode: 'all', children: [row] }, local);
        const d = { ...def, questions: [q, owner], views: [], sections: def.sections };
        d.questions[1] = { ...owner, visibleWhen: cond };
        const errors = lintDefinition(d).errors.filter((e) => e.rule.startsWith('condition') || e.rule === 'unknown-option' || e.rule === 'unknown-operator');
        expect(errors, `${type} ${op.id}`).toEqual([]);
      }
    }
  });
});

describe('rows and conditions', () => {
  const leaf = (ref: string, op: string, value = ''): LeafRow => ({ ...emptyLeaf(), ref, op, value });
  const group = (mode: GroupRow['mode'], ...children: GroupRow['children']): GroupRow => ({ kind: 'group', key: 'g', mode, children });

  it('says what is missing in an unfinished row, and nothing once it is complete', () => {
    expect(problemsOf(group('all', leaf('', '')), byId, none).size).toBe(1);
    expect([...problemsOf(group('all', leaf('q.size', 'gt', 'many')), byId, none).values()]).toEqual(['Enter a number.']);
    expect([...problemsOf(group('all', leaf('q.kind', 'eq', '')), byId, none).values()]).toEqual(['Choose an answer.']);
    expect(problemsOf(group('all', leaf('q.kind', 'eq', 'opt.a')), byId, none).size).toBe(0);
    expect([...problemsOf(group('all'), byId, none).values()]).toEqual(['Add at least one condition.']);
  });

  it('builds all / any / none / not-all, and nested groups, as the condition language', () => {
    const a = leaf('q.flag', 'yes');
    const b = leaf('q.size', 'gte', '10');
    expect(conditionFromRows(group('all', a, b), byId)).toEqual({ all: [{ isTrue: { answer: 'q.flag' } }, { gte: [{ answer: 'q.size' }, 10] }] });
    expect(conditionFromRows(group('any', a, b), byId)).toEqual({ any: [{ isTrue: { answer: 'q.flag' } }, { gte: [{ answer: 'q.size' }, 10] }] });
    expect(conditionFromRows(group('none', a, b), byId)).toEqual({ not: { any: [{ isTrue: { answer: 'q.flag' } }, { gte: [{ answer: 'q.size' }, 10] }] } });
    expect(conditionFromRows(group('all', a), byId)).toEqual({ isTrue: { answer: 'q.flag' } });
    expect(conditionFromRows(group('all', leaf('q.flag', 'no'), group('any', a, b)), byId, 'Because')).toEqual({ label: 'Because', all: [{ eq: [{ answer: 'q.flag' }, false] }, { any: [{ isTrue: { answer: 'q.flag' } }, { gte: [{ answer: 'q.size' }, 10] }] }] });
  });

  it('reads a stored condition back into rows, and refuses a shape it cannot show instead of showing code', () => {
    const cond: Condition = { all: [{ isTrue: { answer: 'q.flag' } }, { not: { any: [{ eq: [{ answer: 'q.kind' }, 'opt.a'] }] } }] };
    const rows = rowsFromCondition(cond, byId)!;
    expect(conditionFromRows(rows, byId)).toEqual({ all: [{ isTrue: { answer: 'q.flag' } }, { not: { any: [{ eq: [{ answer: 'q.kind' }, 'opt.a'] }] } }] });
    expect(rowsFromCondition({ const: true }, byId)).toBeNull();
    expect(rowsFromCondition(null, byId)?.children).toEqual([]);
  });
});

describe('the rule in plain words', () => {
  it('reads each kind of test and each combination as a sentence', () => {
    expect(describeCondition({ isTrue: { answer: 'q.flag' } }, ctx)).toBe('“Is a vendor involved?” is Yes');
    expect(describeCondition({ eq: [{ answer: 'q.kind' }, 'opt.a'] }, ctx)).toBe('“What kind of work is it?” is “Software”');
    expect(describeCondition({ includes: [{ answer: 'q.tags' }, 'tag.y'] }, ctx)).toBe('“Which areas apply?” includes “Research”');
    expect(describeCondition({ gt: [{ answer: 'q.size' }, 10] }, ctx)).toBe('“How many people will use it?” is more than 10');
    expect(describeCondition({ all: [{ isTrue: { answer: 'q.flag' } }, { any: [{ isTrue: { answer: 'q.fact' } }, { gt: [{ answer: 'q.size' }, 3] }] }] }, ctx)).toBe(
      '“Is a vendor involved?” is Yes and either “Does it touch patient data?” is Yes or “How many people will use it?” is more than 3',
    );
    expect(describeCondition({ not: { any: [{ isTrue: { answer: 'q.flag' } }] } }, ctx)).toContain('none of these is true');
  });

  it('explains a Try it result with the deciding part and the answer given', () => {
    const cond: Condition = { all: [{ isTrue: { answer: 'q.flag' } }, { gt: [{ answer: 'q.size' }, 3] }] };
    const e = explain(cond, { answers: { 'q.flag': true, 'q.size': 2 } });
    expect(e.result).toBe(false);
    const texts = e.leaves.map((l) => explainLeafText(l, ctx));
    expect(texts).toEqual(['“How many people will use it?” was answered 2, so the test “How many people will use it?” is more than 3 is not met.']);
    expect(evaluate(cond, { answers: { 'q.flag': true, 'q.size': 5 } })).toBe(true);
    const unanswered = explain(cond, { answers: {} });
    expect(explainLeafText(unanswered.leaves[0]!, ctx)).toMatch(/was not answered/);
  });
});

describe('placement and ids', () => {
  it('a rule may read only the questions that come before its own', () => {
    expect(earlierThan(def.questions, 'q.flag').map((q) => q.id)).toEqual(['q.name', 'q.cost', 'q.kind', 'q.tags']);
    expect(earlierThan(def.questions, 'q.name')).toEqual([]);
  });
  it('makes an id from the words, and never one that is taken', () => {
    expect(freshId('s1.', 'Is a vendor chosen?', new Set())).toBe('s1.is-a-vendor-chosen');
    expect(freshId('s1.', 'Is a vendor chosen?', new Set(['s1.is-a-vendor-chosen']))).toBe('s1.is-a-vendor-chosen-2');
  });
});
