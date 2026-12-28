import { describe, expect, it } from 'vitest';
import type { Definition } from '../definitions/types.ts';
import { LINT_RULE_IDS, lintDefinition, type LintOptions, type LintRuleId } from './index.ts';
import { doorCases } from './doorFixtures.ts';
import { retrievalCases } from './retrievalFixtures.ts';
import { routingAddsCases, withValidAdds } from './routingAddsFixtures.ts';
import { minimalDefinition } from './minimalDefinition.ts';

type Mutation = (d: Definition) => void;
const q = (d: Definition, id: string) => d.questions.find((x) => x.id === id)!;
// Mutations deliberately build invalid data, so they work on a loosely typed view.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const loose = (d: Definition) => d as unknown as Record<string, any>;

interface Case {
  rule: LintRuleId;
  mutate: Mutation;
  options?: () => LintOptions;
}

/** Adds a yes/no-with-description question that carries from `q.flag`, with the given carry-forward overrides. */
const withDescribe = (d: Definition, over: Partial<NonNullable<Definition['questions'][number]['carryForward']>>, type: 'yesNo' | 'yesNoDescribe' = 'yesNoDescribe'): void => {
  d.questions.push({
    id: 'q.risk',
    sectionId: 's1',
    label: 'Does it rely on automation?',
    type,
    groups: [3],
    carryForward: { from: 'q.flag', map: 'toYesNoDescribe', ...over },
  });
  d.views[1]!.questionIds.push('q.risk');
};

const prevVersion = (change: (d: Definition) => void): LintOptions => {
  const prev = minimalDefinition();
  prev.version = 1;
  change(prev);
  return { previousVersions: [prev] };
};

const cases: Case[] = [
  { rule: 'short-label-too-long', mutate: (d) => void (q(d, 'q.name').shortLabel = 'A short label that is far too long') },
  { rule: 'short-label-missing', mutate: (d) => void (q(d, 'q.cost').label = 'What is the total expected cost of the project?') },
  { rule: 'page-text-unknown-group', mutate: (d) => void (loose(d)['views'][0].layout.pageLabels = { nowhere: 'Nowhere' }) },
  { rule: 'duplicate-id', mutate: (d) => d.questions.push({ ...q(d, 'q.name') }) },
  { rule: 'unknown-field-type', mutate: (d) => void (loose(d)['questions'][0].type = 'hologram') },
  { rule: 'options-mismatch', mutate: (d) => void delete q(d, 'q.tags').options },
  {
    rule: 'reserved-id-prefix',
    mutate: (d) => {
      q(d, 'q.cost').id = 'fu.cost';
      d.views[0]!.questionIds[1] = 'fu.cost';
    },
  },
  { rule: 'empty-view', mutate: (d) => d.views.push({ ...d.views[0]!, id: 'v3', questionIds: [] }) },
  { rule: 'unknown-layout-kind', mutate: (d) => void (loose(d)['views'][0].layout.kind = 'carousel') },
  { rule: 'unknown-section', mutate: (d) => void (q(d, 'q.cost').sectionId = 'nope') },
  { rule: 'unknown-question', mutate: (d) => d.views[0]!.questionIds.push('q.ghost') },
  { rule: 'unknown-option', mutate: (d) => void (q(d, 'q.detail').visibleWhen = { eq: [{ answer: 'q.kind' }, 'opt.zzz'] }) },
  { rule: 'unknown-view', mutate: (d) => void (d.views[1]!.contextViewIds = ['v9']) },
  { rule: 'unknown-stage', mutate: (d) => void (d.aiTasks[0]!.stages = ['nowhere']) },
  { rule: 'unknown-domain', mutate: (d) => void (d.rubrics[0]!.domain = 'dX') },
  { rule: 'unknown-fact', mutate: (d) => void (loose(d)['routing'].rules[0].when = { gt: [{ fact: 'routing.nope' }, 1] }) },
  { rule: 'unknown-rubric', mutate: (d) => void (d.aiTasks[0]!.rubricId = 'r9') },
  { rule: 'unknown-stage', mutate: (d) => void (d.workflow.transitions[0]!.branches = [{ requires: [], to: 'nowhere' }]) },
  { rule: 'unknown-role', mutate: (d) => void (d.workflow.transitions[0]!.roles = ['wizard' as never]) },
  { rule: 'unknown-operator', mutate: (d) => void (q(d, 'q.detail').visibleWhen = { xor: [] } as never) },
  { rule: 'condition-type-mismatch', mutate: (d) => void (q(d, 'q.detail').visibleWhen = { gt: [{ answer: 'q.flag' }, 3] }) },
  {
    rule: 'condition-too-deep',
    mutate: (d) => {
      let c: unknown = { const: true };
      for (let i = 0; i < 70; i++) c = { not: c };
      q(d, 'q.detail').visibleWhen = c as never;
    },
  },
  { rule: 'condition-forward-reference', mutate: (d) => void (q(d, 'q.kind').visibleWhen = { isTrue: { answer: 'q.flag' } }) },
  { rule: 'condition-never-met', mutate: (d) => void (q(d, 'q.detail').visibleWhen = { any: [] }) },
  { rule: 'required-reads-later', mutate: (d) => void (q(d, 'q.kind').required = { isTrue: { answer: 'q.flag' } }) },
  { rule: 'condition-forward-reference', mutate: (d) => void (q(d, 'q.flag').visibleWhen = { isTrue: { answer: 'q.flag' } }) },
  { rule: 'fact-in-question-condition', mutate: (d) => void (q(d, 'q.detail').visibleWhen = { gt: [{ fact: 'routing.count' }, 0] }) },
  { rule: 'required-never-visible', mutate: (d) => Object.assign(q(d, 'q.detail'), { required: true, visibleWhen: { const: false } }) },
  {
    rule: 'required-never-visible',
    mutate: (d) => {
      q(d, 'q.detail').required = true;
      d.views[1]!.questionIds = ['q.flag', 'q.fact'];
    },
  },
  { rule: 'carry-forward-incompatible', mutate: (d) => void (q(d, 'q.fact').carryForward = { from: 'q.name', map: 'identity' }) },
  { rule: 'unknown-question', mutate: (d) => withDescribe(d, { describeFrom: 'q.ghost' }) },
  { rule: 'carry-forward-incompatible', mutate: (d) => withDescribe(d, { describeFrom: 'q.fact' }) },
  { rule: 'carry-forward-incompatible', mutate: (d) => withDescribe(d, { map: 'identity', describeFrom: 'q.detail' }, 'yesNo') },
  { rule: 'carry-forward-incompatible', mutate: (d) => withDescribe(d, { describeFrom: 'q.risk' }) },
  { rule: 'domain-rule-count', mutate: (d) => d.domains.push({ id: 'd3', label: 'Legal' }) },
  {
    rule: 'manual-domain-computed-rule',
    mutate: (d) => d.routing.rules.push({ domain: 'd2', mode: 'computed', pass: 1, when: { const: true }, reason: 'r', reasonNotRouted: 'n', source: 's' }),
  },
  { rule: 'routing-open-type', mutate: (d) => void (loose(d)['routing'].rules[0].when = { eq: [{ answer: 'q.name' }, 'x'] }) },
  { rule: 'pass1-reads-derived-fact', mutate: (d) => void (loose(d)['routing'].rules[0].when = { gt: [{ fact: 'routing.count' }, 0] }) },
  {
    rule: 'routing-example-failed',
    mutate: () => undefined,
    options: () => ({ runRoutingExamples: () => [{ exampleId: 'ex1', message: 'expected d1 to be routed but it was not' }] }),
  },
  { rule: 'draft-stage-count', mutate: (d) => void (d.workflow.stages[1]!.kind = 'draft') },
  {
    rule: 'initial-not-draft',
    mutate: (d) => void (d.workflow.initial = 'review'),
  },
  {
    rule: 'stage-unreachable',
    mutate: (d) => {
      d.workflow.stages.push({ id: 'orphan', label: 'Orphan', kind: 'active', owner: 'ba', whatHappensNext: '-', editable: [], queue: false });
      d.workflow.transitions.push({ id: 'o2d', label: 'Close', from: ['orphan'], to: 'done', roles: ['ba'], requires: [], reason: 'none', reasonVisibleToSubmitter: true, undoable: false });
    },
  },
  {
    rule: 'stage-dead-end',
    mutate: (d) => {
      d.workflow.stages.push({ id: 'stuck', label: 'Stuck', kind: 'active', owner: 'ba', whatHappensNext: '-', editable: [], queue: false });
      d.workflow.transitions.push({ id: 'r2s', label: 'Park', from: ['review'], to: 'stuck', roles: ['ba'], requires: [], reason: 'none', reasonVisibleToSubmitter: true, undoable: false });
    },
  },
  { rule: 'unknown-requirement-kind', mutate: (d) => void (d.workflow.transitions[0]!.requires = [{ approvedByMoon: true } as never]) },
  { rule: 'unknown-effect-kind', mutate: (d) => void (d.workflow.transitions[0]!.effects = ['explode' as never]) },
  { rule: 'review-stage-sign-off', mutate: (d) => void delete d.workflow.stages[1]!.signOffOpen },
  { rule: 'rubric-weights', mutate: (d) => void (d.rubrics[0]!.criteria[0]!.weight = 0.9) },
  { rule: 'rubric-status', mutate: (d) => void (loose(d)['rubrics'][0].status = 'draft') },
  { rule: 'unknown-ai-task-kind', mutate: (d) => void (loose(d)['aiTasks'][0].kind = 'telepathy') },
  {
    rule: 'id-type-changed',
    mutate: () => undefined,
    options: () => prevVersion((p) => void (q(p, 'q.cost').type = 'number')),
  },
  {
    rule: 'option-meaning-changed',
    mutate: () => undefined,
    options: () => prevVersion((p) => void (q(p, 'q.kind').options![0]!.label = 'Hardware')),
  },
  { rule: 'id-like-label', mutate: (d) => void (q(d, 'q.cost').label = 'fact.hasAgreement') },
  { rule: 'question-not-in-view', mutate: (d) => void (d.views[1]!.questionIds = ['q.flag', 'q.fact']) },
  { rule: 'routing-adds-evidence-unused', mutate: (d) => { withValidAdds(d); d.routing.criteria![0]!.evidenceTerms = ['patient']; } },
  { rule: 'sample-rubric', mutate: () => undefined, options: () => ({ deployed: true }) },
];

describe('lintDefinition', () => {
  it('lints the minimal valid definition clean', () => {
    expect(lintDefinition(minimalDefinition())).toEqual({ errors: [], warnings: [] });
  });

  it('accepts a describeFrom that names an earlier text question (D-54)', () => {
    const d = minimalDefinition();
    withDescribe(d, { describeFrom: 'q.detail' });
    expect(lintDefinition(d)).toEqual({ errors: [], warnings: [] });
  });

  it('accepts a yes/no-with-description carry from a single-choice source, and still refuses a text source (ARCH-ai-routing-adds §2A.2)', () => {
    const d = minimalDefinition();
    withDescribe(d, {});
    const flag = q(d, 'q.flag');
    flag.type = 'singleChoice';
    flag.options = [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }, { id: 'unsure', label: 'Unsure' }];
    expect(lintDefinition(d, { runRoutingExamples: () => [] }).errors.filter((e) => e.rule === 'carry-forward-incompatible')).toEqual([]);
    flag.type = 'shortText';
    delete flag.options;
    expect(lintDefinition(d, { runRoutingExamples: () => [] }).errors.some((e) => e.rule === 'carry-forward-incompatible')).toBe(true);
  });

  it('accepts page labels and notes keyed by page groups of the view', () => {
    const d = minimalDefinition();
    q(d, 'q.name').pageGroup = 'first';
    q(d, 'q.cost').pageGroup = 'first';
    const layout = d.views[0]!.layout;
    if (layout.kind !== 'paged') throw new Error('expected a paged view');
    layout.chunkBy = 'pageGroup';
    layout.pageLabels = { first: 'First page' };
    layout.pageNotes = { first: 'A note.' };
    expect(lintDefinition(d)).toEqual({ errors: [], warnings: [] });
  });

  it('does not mutate its input', () => {
    const d = minimalDefinition();
    const copy = structuredClone(d);
    lintDefinition(d);
    expect(d).toEqual(copy);
  });

  it.each(cases.map((c, i) => [`${c.rule} #${i}`, c] as const))('%s fires exactly its rule', (_name, c) => {
    const d = minimalDefinition();
    c.mutate(d);
    const result = lintDefinition(d, c.options?.() ?? {});
    const ids = [...result.errors, ...result.warnings].map((i) => i.rule);
    expect([...new Set(ids)]).toEqual([c.rule]);
    const issue = [...result.errors, ...result.warnings][0]!;
    expect(issue.message.length).toBeGreaterThan(10);
    expect(issue.path).not.toBe('');
  });

  it('has a failing fixture for every rule id', () => {
    const covered = new Set([...cases, ...doorCases, ...retrievalCases, ...routingAddsCases].map((c) => c.rule));
    expect(LINT_RULE_IDS.filter((r) => !covered.has(r))).toEqual([]);
  });

  it('puts errors and warnings in the right bucket', () => {
    const d = minimalDefinition();
    d.views[1]!.questionIds = ['q.flag', 'q.fact'];
    d.views[0]!.questionIds = [];
    const r = lintDefinition(d);
    expect(r.errors.map((i) => i.rule)).toContain('empty-view');
    expect(r.warnings.map((i) => i.rule)).toContain('question-not-in-view');
    // The editor's list says "Pages", so the messages do too.
    const said = [...r.errors, ...r.warnings].filter((x) => ['empty-view', 'question-not-in-view', 'required-never-visible'].includes(x.rule)).map((x) => x.message);
    expect(said.join(' ')).toContain('is on no page, so nobody can answer it. Add it to a page or remove it.');
    expect(said.join(' ')).not.toMatch(/\bview\b/);
  });

  it('accepts a question id that merely contains "fu." later in the id', () => {
    const d = minimalDefinition();
    q(d, 'q.cost').id = 'q.fu.cost';
    d.views[0]!.questionIds[1] = 'q.fu.cost';
    expect(lintDefinition(d).errors).toEqual([]);
  });

  it('allows reusing an id with the same type', () => {
    const r = lintDefinition(minimalDefinition(), { previousVersions: [minimalDefinition()] });
    expect(r).toEqual({ errors: [], warnings: [] });
  });

  it('reports an exception from the routing example runner as an error', () => {
    const r = lintDefinition(minimalDefinition(), { runRoutingExamples: () => { throw new Error('boom'); } });
    expect(r.errors.map((e) => e.rule)).toEqual(['routing-example-failed']);
    expect(r.errors[0]!.message).toContain('boom');
  });

  it('passes the definition and its examples to the runner', () => {
    let seen = 0;
    lintDefinition(minimalDefinition(), { runRoutingExamples: (_d, ex) => { seen = ex.length; return []; } });
    expect(seen).toBe(1);
  });

  it('does not crash on a hostile condition', () => {
    const d = minimalDefinition();
    q(d, 'q.detail').visibleWhen = { all: [null, 5, { eq: 'x' }, { any: 'x' }] } as never;
    expect(() => lintDefinition(d)).not.toThrow();
    expect(lintDefinition(d).errors.every((e) => e.rule === 'unknown-operator')).toBe(true);
  });
});
