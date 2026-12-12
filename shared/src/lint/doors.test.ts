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

  it('warns once per marked sample item, as a warning and never an error, naming the item', () => {
    const d = doorBase();
    d.doorRequirements![0]!.sampleSetup = true;
    d.doorProfiles![0]!.sampleSetup = true;
    const r = lintDefinition(d);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.rule)).toEqual(['door-sample-setup', 'door-sample-setup']);
    expect(r.warnings[0]!.entity).toEqual({ kind: 'door requirement', id: 'r.q' });
    expect(r.warnings[1]!.entity).toEqual({ kind: 'door profile', id: d.doorProfiles![0]!.domain });
    expect(r.warnings[0]!.message).toContain('SAMPLE');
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

  it('accepts a produced document the submitter issues when the submitter can read it, and one only staff issue', () => {
    const d = doorBase();
    const pd = d.doorRequirements!.find((r) => r.id === 'r.pd')!;
    pd.settings.responsible = ['submitter', 'reviewer'];
    pd.settings.submitterSees = 'statusAndContent';
    expect(lintDefinition(d).errors).toEqual([]);
    pd.settings.responsible = ['reviewer'];
    pd.settings.submitterSees = 'nothing';
    expect(lintDefinition(d).errors).toEqual([]);
  });

  it('says why a produced document the submitter issues must be readable by the submitter', () => {
    const d = doorBase();
    d.doorRequirements!.find((r) => r.id === 'r.pd')!.settings.responsible = ['submitter'];
    const e = lintDefinition(d).errors.find((i) => i.rule === 'door-produced-document-submitter')!;
    expect(e.message).toContain('Business case');
    expect(e.message).toContain('must be able to read');
    expect(e.entity).toEqual({ kind: 'door requirement', id: 'r.pd' });
  });

  it('door-shared-visibility: a requirement the owner and staff both answer must show the owner its content', () => {
    const d = doorBase();
    const r = d.doorRequirements!.find((x) => x.id === 'r.q')!;
    r.settings.responsible = ['submitter', 'reviewer'];
    r.settings.submitterSees = 'status';
    const e = lintDefinition(d).errors.find((i) => i.rule === 'door-shared-visibility')!;
    expect(e.message).toContain('Warehouse intake questions');
    expect(e.message).toContain('"What the request owner sees"');
    expect(e.message).toContain('status and content');
    expect(e.message).not.toMatch(/door\b/i);
    expect(e.entity).toEqual({ kind: 'door requirement', id: 'r.q' });
    expect(e.path).toBe('doorRequirements[0].settings.submitterSees');
  });

  it('door-shared-visibility passes for status and content, for staff only, for the owner only, when inactive, and when undecided (reported as undecided instead)', () => {
    const d = doorBase();
    const r = d.doorRequirements!.find((x) => x.id === 'r.q')!;
    r.settings.responsible = ['submitter', 'ba', 'reviewer'];
    r.settings.submitterSees = 'statusAndContent';
    expect(lintDefinition(d).errors).toEqual([]);
    for (const [who, sees] of [[['reviewer', 'ba'], 'nothing'], [['submitter'], 'nothing']] as const) {
      r.settings.responsible = [...who];
      r.settings.submitterSees = sees;
      expect(ids(d)).not.toContain('door-shared-visibility');
    }
    r.settings.responsible = ['submitter', 'ba'];
    r.settings.submitterSees = 'nothing';
    r.status = 'inactive';
    expect(ids(d)).not.toContain('door-shared-visibility');
    r.status = 'active';
    r.settings.submitterSees = null;
    expect(ids(d)).toEqual(['door-setting-undecided']);
  });

  it('door-shared-visibility is decided per question: it names the question and both requirements, and every requirement showing it is checked', () => {
    const d = doorBase();
    const staff = d.doorRequirements!.find((x) => x.id === 'r.q')!;
    staff.settings.responsible = ['reviewer'];
    staff.settings.submitterSees = 'nothing';
    d.doorRequirements!.push({ ...structuredClone(staff), id: 'r.q2', label: 'Owner copy', settings: { ...structuredClone(staff.settings), responsible: ['submitter'], submitterSees: 'status' } });
    const found = lintDefinition(d).errors.filter((i) => i.rule === 'door-shared-visibility');
    expect(found.map((e) => e.entity)).toEqual([{ kind: 'door requirement', id: 'r.q' }, { kind: 'door requirement', id: 'r.q2' }]);
    for (const e of found) for (const word of ['Which tables are needed?', 'Warehouse intake questions', 'Owner copy']) expect(e.message).toContain(word);
    d.doorRequirements!.find((x) => x.id === 'r.q2')!.status = 'inactive';
    expect(ids(d)).not.toContain('door-shared-visibility');
    const q2 = d.doorRequirements!.find((x) => x.id === 'r.q2')!;
    q2.status = 'active';
    staff.settings.submitterSees = 'statusAndContent';
    q2.settings.submitterSees = 'statusAndContent';
    expect(lintDefinition(d).errors).toEqual([]);
  });

  it('does not check an inactive produced document', () => {
    const d = doorBase();
    const pd = d.doorRequirements!.find((r) => r.id === 'r.pd')!;
    pd.settings.responsible = ['submitter'];
    pd.status = 'inactive';
    expect(ids(d)).not.toContain('door-produced-document-submitter');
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
