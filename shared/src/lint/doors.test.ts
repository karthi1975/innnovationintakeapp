import { describe, expect, it } from 'vitest';
import type { Definition } from '../definitions/types.ts';
import { LINT_RULES, lintDefinition, type LintRuleId } from './index.ts';
import { doorBase, doorCases } from './doorFixtures.ts';
import { minimalDefinition } from './minimalDefinition.ts';

const DOOR_RULES = Object.keys(LINT_RULES).slice(Object.keys(LINT_RULES).indexOf('door-setting-undecided')) as LintRuleId[];
const ids = (d: Definition) => {
  const r = lintDefinition(d);
  return [...r.errors, ...r.warnings].map((i) => i.rule);
};

describe('door lint rules', () => {
  it('lints the passing door fixture clean', () => {
    expect(lintDefinition(doorBase())).toEqual({ errors: [], warnings: [] });
  });

  it('has a failing fixture for every door rule', () => {
    const covered = new Set(doorCases.map((c) => c.rule));
    expect(DOOR_RULES.filter((r) => !covered.has(r))).toEqual([]);
  });

  it.each(doorCases.map((c, i) => [`${c.rule} #${i}`, c] as const))('%s fires exactly its rule', (_n, c) => {
    const d = doorBase();
    c.mutate(d);
    expect([...new Set(ids(d).filter((r) => !c.also?.includes(r)))]).toEqual([c.rule]);
  });

  it('names the undecided setting in plain words', () => {
    const d = doorBase();
    d.doorRequirements![0]!.settings.appliesWhen = null;
    const e = lintDefinition(d).errors[0]!;
    expect(e.message).toContain('When it applies');
    expect(e.entity).toEqual({ kind: 'door requirement', id: 'r.q' });
  });

  it('allows every setting to be null while the requirement is inactive', () => {
    const d = doorBase();
    const r = d.doorRequirements![0]!;
    r.status = 'inactive';
    r.settings = { responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null };
    expect(lintDefinition(d)).toEqual({ errors: [], warnings: [] });
  });

  it('reports one error per undecided setting', () => {
    const d = doorBase();
    d.doorRequirements![0]!.settings = { responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null };
    expect(ids(d)).toEqual(Array(5).fill('door-setting-undecided'));
  });

  it('accepts a closing stage for a required document', () => {
    const d = doorBase();
    d.doorRequirements![1]!.settings.openIn = ['review', 'done'];
    expect(lintDefinition(d).errors).toEqual([]);
  });

  it('accepts https and /templates/ template links', () => {
    const d = doorBase();
    d.documentKinds![0]!.templateUrl = 'https://example.org/blank.docx';
    expect(lintDefinition(d).errors).toEqual([]);
  });

  it('accepts a well-formed table question', () => {
    const d = minimalDefinition();
    d.questions.push({ id: 'q.tbl', sectionId: 's1', label: 'List the systems involved', type: 'table', groups: [1], columns: [{ id: 'c1', label: 'System', type: 'shortText' }], constraints: { maxRows: 5 } });
    d.views[0]!.questionIds.push('q.tbl');
    expect(lintDefinition(d)).toEqual({ errors: [], warnings: [] });
  });

  it('does not crash on a definition without door collections', () => {
    expect(lintDefinition(minimalDefinition())).toEqual({ errors: [], warnings: [] });
  });
});
