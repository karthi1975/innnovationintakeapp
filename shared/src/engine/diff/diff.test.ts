import { describe, expect, it } from 'vitest';
import type { Definition } from '../../definitions/types.ts';
import { doorBase } from '../../lint/doorFixtures.ts';
import { minimalDefinition } from '../../lint/minimalDefinition.ts';
import { diffDefinitions, jsonEqual, type DiffEntry } from './index.ts';

const find = (entries: DiffEntry[], kind: string, change: string, id: string) =>
  entries.find((e) => e.kind === kind && e.change === change && e.id === id);

describe('diffDefinitions', () => {
  it('reports nothing for identical definitions, ignoring version and key order', () => {
    const a = minimalDefinition();
    const b = structuredClone(a);
    b.version = 2;
    b.basedOnVersion = 1;
    b.questions[0] = Object.fromEntries(Object.entries(b.questions[0]!).reverse()) as never;
    const d = diffDefinitions(a, b);
    expect(d.isEmpty).toBe(true);
    expect(d.counts).toEqual({ added: 0, removed: 0, changed: 0 });
  });

  it('reports added, removed and changed questions', () => {
    const a = minimalDefinition();
    const b = structuredClone(a);
    b.questions.push({ id: 'q.new', sectionId: 's1', label: 'A new one', type: 'number', groups: [3] });
    b.questions = b.questions.filter((q) => q.id !== 'q.tags');
    b.views[0]!.questionIds = b.views[0]!.questionIds.filter((id) => id !== 'q.tags');
    b.questions.find((q) => q.id === 'q.cost')!.label = 'What is the budget?';
    const { entries } = diffDefinitions(a, b);
    expect(find(entries, 'question', 'added', 'q.new')?.summary).toBe('Added question "A new one"');
    expect(find(entries, 'question', 'removed', 'q.tags')).toBeDefined();
    const changed = find(entries, 'question', 'changed', 'q.cost');
    expect(changed?.fields).toEqual([{ field: 'label', before: 'What will it cost?', after: 'What is the budget?' }]);
    expect(changed?.summary).toContain('label');
  });

  it('reports options added, removed and relabelled under their question', () => {
    const a = minimalDefinition();
    const b = structuredClone(a);
    const kind = b.questions.find((q) => q.id === 'q.kind')!;
    kind.options = [{ id: 'opt.a', label: 'Software tool' }, { id: 'opt.c', label: 'Service' }];
    const { entries } = diffDefinitions(a, b);
    expect(find(entries, 'option', 'changed', 'opt.a')).toMatchObject({ parentId: 'q.kind', fields: [{ field: 'label', before: 'Software', after: 'Software tool' }] });
    expect(find(entries, 'option', 'added', 'opt.c')?.parentId).toBe('q.kind');
    expect(find(entries, 'option', 'removed', 'opt.b')?.parentId).toBe('q.kind');
    // the question itself is not reported as changed just because its options were
    expect(find(entries, 'question', 'changed', 'q.kind')).toBeUndefined();
  });

  it('reports view changes', () => {
    const a = minimalDefinition();
    const b = structuredClone(a);
    b.views[0]!.questionIds.push('q.flag');
    b.views.push({ ...b.views[0]!, id: 'v3', title: 'Extra' });
    b.views = b.views.filter((v) => v.id !== 'v2');
    const { entries } = diffDefinitions(a, b);
    expect(find(entries, 'view', 'changed', 'v1')?.fields?.[0]?.field).toBe('questionIds');
    expect(find(entries, 'view', 'added', 'v3')).toBeDefined();
    expect(find(entries, 'view', 'removed', 'v2')).toBeDefined();
  });

  it('reports routing rules by domain, plus examples and derived facts', () => {
    const a = minimalDefinition();
    const b = structuredClone(a);
    const rule = b.routing.rules[0]!;
    if (rule.mode === 'computed') rule.when = { isTrue: { answer: 'q.flag' } };
    b.routing.rules.pop();
    b.routing.examples[0]!.expectRouted = [];
    b.routing.examples.push({ id: 'ex2', label: 'Two', answers: {}, expectRouted: [] });
    b.routing.derivedFacts = [];
    const { entries } = diffDefinitions(a, b);
    expect(find(entries, 'routingRule', 'changed', 'd1')?.fields?.[0]?.field).toBe('when');
    expect(find(entries, 'routingRule', 'removed', 'd2')).toBeDefined();
    expect(find(entries, 'routingExample', 'changed', 'ex1')).toBeDefined();
    expect(find(entries, 'routingExample', 'added', 'ex2')).toBeDefined();
    expect(find(entries, 'derivedFact', 'removed', 'routing.count')).toBeDefined();
  });

  it('reports stages and transitions', () => {
    const a = minimalDefinition();
    const b = structuredClone(a);
    b.workflow.stages[1]!.label = 'Under review';
    b.workflow.stages.push({ id: 'hold', label: 'On hold', kind: 'active', owner: 'ba', whatHappensNext: '-', editable: [], queue: false });
    b.workflow.transitions[0]!.roles = ['submitter', 'ba'];
    b.workflow.transitions = b.workflow.transitions.filter((t) => t.id !== 'return');
    b.workflow.transitions.push({ id: 'park', label: 'Park', from: ['review'], to: 'hold', roles: ['ba'], requires: [], reason: 'none', reasonVisibleToSubmitter: true, undoable: false });
    const { entries, counts, isEmpty } = diffDefinitions(a, b);
    expect(find(entries, 'stage', 'changed', 'review')?.label).toBe('Under review');
    expect(find(entries, 'stage', 'added', 'hold')).toBeDefined();
    expect(find(entries, 'transition', 'changed', 'submit')?.fields?.[0]?.field).toBe('roles');
    expect(find(entries, 'transition', 'removed', 'return')).toBeDefined();
    expect(find(entries, 'transition', 'added', 'park')).toBeDefined();
    expect(isEmpty).toBe(false);
    expect(counts).toEqual({ added: 2, removed: 1, changed: 2 });
  });

  it('reports a change of initial stage', () => {
    const a = minimalDefinition();
    const b: Definition = structuredClone(a);
    b.workflow.initial = 'review';
    expect(diffDefinitions(a, b).entries.some((e) => e.id === '(initial stage)')).toBe(true);
  });

  it('is symmetric: added in one direction is removed in the other', () => {
    const a = minimalDefinition();
    const b = structuredClone(a);
    b.sections.push({ id: 's2', title: 'More', order: 2 });
    expect(diffDefinitions(a, b).counts.added).toBe(1);
    expect(diffDefinitions(b, a).counts.removed).toBe(1);
  });
});

describe('diffDefinitions: IT-domain items', () => {
  it('reports a changed requirement setting', () => {
    const a = doorBase();
    const b = structuredClone(a);
    b.doorRequirements![0]!.settings.submitterSees = 'statusAndContent';
    const { entries, isEmpty, counts } = diffDefinitions(a, b);
    expect(isEmpty).toBe(false);
    expect(counts).toEqual({ added: 0, removed: 0, changed: 1 });
    expect(entries[0]).toMatchObject({ kind: 'doorRequirement', change: 'changed', id: 'r.q', label: 'Warehouse intake questions' });
    expect(entries[0]!.fields!.map((f) => f.field)).toEqual(['settings']);
  });

  it('reports added and removed requirements, document kinds and door profiles', () => {
    const a = doorBase();
    const b = structuredClone(a);
    b.doorRequirements = b.doorRequirements!.filter((r) => r.id !== 'r.pd');
    b.documentKinds!.push({ ...b.documentKinds![0]!, id: 'k2', label: 'Another kind' });
    b.doorProfiles = [];
    const { entries } = diffDefinitions(a, b);
    expect(find(entries, 'doorRequirement', 'removed', 'r.pd')).toBeDefined();
    expect(find(entries, 'documentKind', 'added', 'k2')?.summary).toBe('Added kind of document "Another kind"');
    expect(find(entries, 'doorProfile', 'removed', 'd1')).toBeDefined();
    expect(diffDefinitions(b, a).counts).toEqual({ added: 2, removed: 1, changed: 0 });
  });

  it('a definition with no door items diffs exactly as before', () => {
    const a = minimalDefinition();
    expect(diffDefinitions(a, structuredClone(a)).isEmpty).toBe(true);
    const b = structuredClone(a);
    b.doorRequirements = [];
    expect(diffDefinitions(a, b).isEmpty).toBe(true);
  });
});

describe('jsonEqual', () => {
  it('treats undefined properties as absent and ignores key order', () => {
    expect(jsonEqual({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(jsonEqual({ a: [1, { x: 1, y: 2 }] }, { a: [1, { y: 2, x: 1 }] })).toBe(true);
    expect(jsonEqual([1, 2], [2, 1])).toBe(false);
  });
});
