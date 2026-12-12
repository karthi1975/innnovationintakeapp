import { describe, expect, it } from 'vitest';
import { minimalDefinition } from '../lint/minimalDefinition.ts';
import { lintDefinition } from '../lint/lint.ts';
import { applyEdit, CLEARABLE_FIELDS, describeEntityKey, entityKeyOf, type DefinitionEdit } from './edits.ts';
import type { DocumentKind, DoorProfile, DoorRequirement } from './doors.ts';
import type { Condition, Definition, Question } from './types.ts';

const base = (): Definition => minimalDefinition();
const must = (def: Definition, edit: DefinitionEdit): Definition => {
  const r = applyEdit(def, edit);
  if (!r.ok) throw new Error(r.message);
  return r.definition;
};
const newQ: Question = { id: 'q.new', sectionId: 's1', label: 'What is the budget code?', type: 'shortText', groups: [1] };

describe('applyEdit', () => {
  it('never changes its input and names the one entity it changed', () => {
    const def = base();
    const before = JSON.stringify(def);
    const r = applyEdit(def, { op: 'add', collection: 'question', item: newQ });
    expect(JSON.stringify(def)).toBe(before);
    expect(r).toMatchObject({ ok: true, entity: 'question:q.new' });
    if (r.ok) expect(r.definition.questions.at(-1)?.id).toBe('q.new');
  });

  it('adds at an index, refuses a duplicate id, and refuses a missing id', () => {
    const at = must(base(), { op: 'add', collection: 'question', item: newQ, index: 1 });
    expect(at.questions.map((q) => q.id).slice(0, 3)).toEqual(['q.name', 'q.new', 'q.cost']);
    expect(applyEdit(base(), { op: 'add', collection: 'question', item: { ...newQ, id: 'q.name' } })).toMatchObject({ ok: false, code: 'DUPLICATE' });
    expect(applyEdit(base(), { op: 'add', collection: 'question', item: { ...newQ, id: ' ' } })).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('clears columns, aiExcluded and scope of a question, so a table can change type and AI can be allowed again', () => {
    let def = must(base(), { op: 'update', collection: 'question', id: 'q.name', set: { type: 'table', columns: [{ id: 'c1', label: 'One', type: 'shortText' }], aiExcluded: true, scope: 'door', constraints: { maxRows: 4, maxLength: 20 } } });
    def = must(def, { op: 'update', collection: 'question', id: 'q.name', clear: ['columns', 'aiExcluded', 'scope'], set: { type: 'shortText', constraints: { maxLength: 20 } } });
    const q = def.questions[0]!;
    expect(q).toMatchObject({ type: 'shortText', constraints: { maxLength: 20 } });
    expect('columns' in q || 'aiExcluded' in q || 'scope' in q).toBe(false);
    expect(CLEARABLE_FIELDS.question).toEqual(expect.arrayContaining(['columns', 'maxRows', 'aiExcluded', 'scope']));
  });

  it('updates fields, clears optional ones, and refuses to change an id or clear a required field', () => {
    let def = must(base(), { op: 'update', collection: 'question', id: 'q.name', set: { help: 'Why we ask: it names the work.' } });
    expect(def.questions[0]?.help).toBe('Why we ask: it names the work.');
    def = must(def, { op: 'update', collection: 'question', id: 'q.name', clear: ['help'] });
    expect(def.questions[0]?.help).toBeUndefined();
    expect(applyEdit(def, { op: 'update', collection: 'question', id: 'q.name', clear: ['label'] })).toMatchObject({ ok: false, code: 'INVALID' });
    expect(applyEdit(def, { op: 'update', collection: 'question', id: 'nope', set: { label: 'x' } })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    expect(applyEdit(def, { op: 'update', collection: 'question', id: 'q.name', set: { id: 'other' } as never })).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('removes, and leaves dangling references for the linter to name', () => {
    const def = must(base(), { op: 'remove', collection: 'question', id: 'q.fact' });
    expect(def.questions.some((q) => q.id === 'q.fact')).toBe(false);
    const errors = lintDefinition(def).errors;
    expect(errors.some((e) => e.rule === 'unknown-question' && e.entity?.kind === 'view')).toBe(true);
    expect(errors.some((e) => e.rule === 'unknown-question' && e.entity?.kind === 'routing rule')).toBe(true);
  });

  it('moves a question, and a section renumbers its order', () => {
    const q = must(base(), { op: 'move', collection: 'question', id: 'q.tags', toIndex: 0 });
    expect(q.questions[0]?.id).toBe('q.tags');
    let def = must(base(), { op: 'add', collection: 'section', item: { id: 's2', title: 'More', order: 2 } });
    def = must(def, { op: 'move', collection: 'section', id: 's2', toIndex: 0 });
    expect(def.sections.map((s) => [s.id, s.order])).toEqual([['s2', 1], ['s1', 2]]);
    expect(applyEdit(base(), { op: 'move', collection: 'question', id: 'q.tags', toIndex: 99 })).toMatchObject({ ok: false, code: 'INVALID' });
    expect(applyEdit(base(), { op: 'move', collection: 'view', id: 'v1', toIndex: 0, toSectionId: 's1' })).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('sets and removes a show/hide condition and a required rule', () => {
    const cond: Condition = { label: 'Software work', eq: [{ answer: 'q.kind' }, 'opt.a'] };
    let def = must(base(), { op: 'setVisibleWhen', questionId: 'q.tags', condition: cond });
    expect(def.questions.find((q) => q.id === 'q.tags')?.visibleWhen).toEqual(cond);
    expect(lintDefinition(def).errors).toEqual([]);
    def = must(def, { op: 'setVisibleWhen', questionId: 'q.tags', condition: null });
    expect(def.questions.find((q) => q.id === 'q.tags')?.visibleWhen).toBeUndefined();
    def = must(def, { op: 'setRequired', questionId: 'q.cost', required: true });
    expect(def.questions.find((q) => q.id === 'q.cost')?.required).toBe(true);
    expect(applyEdit(def, { op: 'setVisibleWhen', questionId: 'nope', condition: null })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('edits the questions of a view: add, remove, reorder (a permutation only)', () => {
    let def = must(base(), { op: 'viewAddQuestion', viewId: 'v1', questionId: 'q.flag', index: 0 });
    expect(def.views[0]?.questionIds[0]).toBe('q.flag');
    def = must(def, { op: 'viewRemoveQuestion', viewId: 'v1', questionId: 'q.flag' });
    def = must(def, { op: 'viewReorderQuestions', viewId: 'v1', questionIds: ['q.tags', 'q.kind', 'q.cost', 'q.name'] });
    expect(def.views[0]?.questionIds).toEqual(['q.tags', 'q.kind', 'q.cost', 'q.name']);
    expect(applyEdit(def, { op: 'viewReorderQuestions', viewId: 'v1', questionIds: ['q.tags'] })).toMatchObject({ ok: false, code: 'INVALID' });
    expect(applyEdit(def, { op: 'viewAddQuestion', viewId: 'v1', questionId: 'q.name' })).toMatchObject({ ok: false, code: 'DUPLICATE' });
  });

  it('edits routing rules, examples, stages, transitions, rubrics and the initial stage', () => {
    let def = must(base(), { op: 'update', collection: 'routingRule', id: 'd1', set: { reason: 'Patient data is in scope.' } as never });
    expect(def.routing.rules[0]).toMatchObject({ domain: 'd1', reason: 'Patient data is in scope.' });
    def = must(def, { op: 'remove', collection: 'routingExample', id: 'ex1' });
    expect(def.routing.examples).toEqual([]);
    def = must(def, { op: 'update', collection: 'stage', id: 'review', set: { label: 'Under review' } });
    def = must(def, { op: 'update', collection: 'transition', id: 'approve', set: { reason: 'required' } });
    def = must(def, { op: 'update', collection: 'rubric', id: 'r1', set: { status: 'approved' } });
    def = must(def, { op: 'setInitialStage', stageId: 'draft' });
    expect(def.workflow.stages.find((s) => s.id === 'review')?.label).toBe('Under review');
    expect(def.workflow.transitions.find((t) => t.id === 'approve')?.reason).toBe('required');
    expect(def.rubrics[0]?.status).toBe('approved');
    expect(applyEdit(def, { op: 'setInitialStage', stageId: 'nowhere' })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('keys an edit by the entity it changes', () => {
    expect(entityKeyOf({ op: 'add', collection: 'question', item: newQ })).toBe('question:q.new');
    expect(entityKeyOf({ op: 'update', collection: 'routingRule', id: 'd1' })).toBe('routingRule:d1');
    expect(entityKeyOf({ op: 'update', collection: 'aiTask', id: 'prefill' })).toBe('aiTask:prefill');
    expect(entityKeyOf({ op: 'setVisibleWhen', questionId: 'q.cost', condition: null })).toBe('question:q.cost');
    expect(entityKeyOf({ op: 'viewRemoveQuestion', viewId: 'v1', questionId: 'q.cost' })).toBe('view:v1');
    expect(entityKeyOf({ op: 'setInitialStage', stageId: 'draft' })).toBe('workflow');
    expect(describeEntityKey('routingRule:d1')).toBe('routing rule "d1"');
  });

  describe('door collections', () => {
    const req: DoorRequirement = {
      kind: 'questions',
      id: 'd1.questions',
      domain: 'd1',
      label: 'Example questions',
      purpose: 'Example purpose.',
      status: 'inactive',
      settings: { responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null },
      contact: null,
      source: 'test',
      viewId: 'v1',
    };
    const kind: DocumentKind = { id: 'k1', label: 'Example kind', description: 'Example.', acceptedExtensions: ['pdf'], templateUrl: null, extractor: 'none', contact: null };
    const profile: DoorProfile = { domain: 'd1', guidance: 'Example guidance.', contacts: [] };

    it('adds to a definition that has no door lists, without changing its input', () => {
      const def = base();
      const before = JSON.stringify(def);
      const r = applyEdit(def, { op: 'add', collection: 'doorRequirement', item: req });
      expect(JSON.stringify(def)).toBe(before);
      expect(r).toMatchObject({ ok: true, entity: 'doorRequirement:d1.questions' });
      if (r.ok) expect(r.definition.doorRequirements).toEqual([req]);
      expect(must(def, { op: 'add', collection: 'documentKind', item: kind }).documentKinds).toEqual([kind]);
      expect(must(def, { op: 'add', collection: 'doorProfile', item: profile }).doorProfiles).toEqual([profile]);
    });

    it('keys a door profile by its domain, and the others by id', () => {
      expect(entityKeyOf({ op: 'add', collection: 'doorProfile', item: profile })).toBe('doorProfile:d1');
      expect(entityKeyOf({ op: 'update', collection: 'documentKind', id: 'k1' })).toBe('documentKind:k1');
      expect(entityKeyOf({ op: 'remove', collection: 'doorRequirement', id: 'd1.questions' })).toBe('doorRequirement:d1.questions');
      expect(describeEntityKey('doorRequirement:d1.questions')).toBe('IT domain requirement "d1.questions"');
      expect(describeEntityKey('documentKind:k1')).toBe('document kind "k1"');
      expect(describeEntityKey('doorProfile:d1')).toBe('IT domain profile "d1"');
    });

    it('refuses a duplicate and a missing id', () => {
      const def = must(must(must(base(), { op: 'add', collection: 'doorRequirement', item: req }), { op: 'add', collection: 'documentKind', item: kind }), { op: 'add', collection: 'doorProfile', item: profile });
      expect(applyEdit(def, { op: 'add', collection: 'doorRequirement', item: req })).toMatchObject({ ok: false, code: 'DUPLICATE' });
      expect(applyEdit(def, { op: 'add', collection: 'documentKind', item: kind })).toMatchObject({ ok: false, code: 'DUPLICATE' });
      expect(applyEdit(def, { op: 'add', collection: 'doorProfile', item: profile })).toMatchObject({ ok: false, code: 'DUPLICATE' });
      expect(applyEdit(base(), { op: 'add', collection: 'doorProfile', item: { ...profile, domain: ' ' } })).toMatchObject({ ok: false, code: 'INVALID' });
    });

    it('updates, clears an optional field, and refuses to change the id or the kind', () => {
      let def = must(base(), { op: 'add', collection: 'doorRequirement', item: { ...req, openQuestions: ['O-1'] } });
      def = must(def, { op: 'update', collection: 'doorRequirement', id: 'd1.questions', set: { status: 'active', label: 'Changed' }, clear: ['openQuestions'] });
      expect(def.doorRequirements?.[0]).toMatchObject({ status: 'active', label: 'Changed' });
      expect(def.doorRequirements?.[0]).not.toHaveProperty('openQuestions');
      expect(applyEdit(def, { op: 'update', collection: 'doorRequirement', id: 'd1.questions', clear: ['label'] })).toMatchObject({ ok: false, code: 'INVALID' });
      expect(applyEdit(def, { op: 'update', collection: 'doorRequirement', id: 'd1.questions', set: { id: 'x' } as never })).toMatchObject({ ok: false, code: 'INVALID' });
      expect(applyEdit(def, { op: 'update', collection: 'doorRequirement', id: 'd1.questions', set: { kind: 'externalForm' } as never })).toMatchObject({ ok: false, code: 'INVALID' });
      expect(applyEdit(def, { op: 'update', collection: 'doorRequirement', id: 'nope', set: { label: 'x' } })).toMatchObject({ ok: false, code: 'NOT_FOUND' });

      let kinds = must(base(), { op: 'add', collection: 'documentKind', item: kind });
      kinds = must(kinds, { op: 'update', collection: 'documentKind', id: 'k1', set: { acceptedExtensions: ['pdf', 'docx'], templateUrl: 'https://example.org/blank' } });
      expect(kinds.documentKinds?.[0]).toMatchObject({ acceptedExtensions: ['pdf', 'docx'], templateUrl: 'https://example.org/blank' });

      let profiles = must(base(), { op: 'add', collection: 'doorProfile', item: profile });
      profiles = must(profiles, { op: 'update', collection: 'doorProfile', id: 'd1', set: { guidance: 'New guidance.' } });
      expect(profiles.doorProfiles?.[0]?.guidance).toBe('New guidance.');
      expect(applyEdit(profiles, { op: 'update', collection: 'doorProfile', id: 'd1', set: { domain: 'd2' } as never })).toMatchObject({ ok: false, code: 'INVALID' });
    });

    it('removes, and says NOT_FOUND when the list or the entry is missing', () => {
      const def = must(must(must(base(), { op: 'add', collection: 'doorRequirement', item: req }), { op: 'add', collection: 'documentKind', item: kind }), { op: 'add', collection: 'doorProfile', item: profile });
      const removed = must(must(must(def, { op: 'remove', collection: 'doorRequirement', id: 'd1.questions' }), { op: 'remove', collection: 'documentKind', id: 'k1' }), { op: 'remove', collection: 'doorProfile', id: 'd1' });
      expect(removed.doorRequirements).toEqual([]);
      expect(removed.documentKinds).toEqual([]);
      expect(removed.doorProfiles).toEqual([]);
      expect(applyEdit(base(), { op: 'remove', collection: 'doorRequirement', id: 'd1.questions' })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
      expect(applyEdit(base(), { op: 'update', collection: 'documentKind', id: 'k1', set: { label: 'x' } })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    });

    it('reorders a door list', () => {
      let def = must(base(), { op: 'add', collection: 'doorRequirement', item: req });
      def = must(def, { op: 'add', collection: 'doorRequirement', item: { ...req, id: 'd1.second' } });
      def = must(def, { op: 'move', collection: 'doorRequirement', id: 'd1.second', toIndex: 0 });
      expect(def.doorRequirements?.map((r) => r.id)).toEqual(['d1.second', 'd1.questions']);
    });
  });
});
