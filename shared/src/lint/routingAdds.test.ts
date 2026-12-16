import { describe, expect, it } from 'vitest';
import { runRoutingExamples } from '../engine/routing/examples.ts';
import { IT_REQUEST_DEFINITION } from '../definitions/seed/itRequest.ts';
import { AI_TASK_KINDS, REQUESTABLE_AI_TASK_KINDS } from '../definitions/registries.ts';
import type { Definition } from '../definitions/types.ts';
import { lintDefinition } from './lint.ts';
import { minimalDefinition } from './minimalDefinition.ts';
import { addsTask, criterion, routingAddsCases, withEvidence, withValidAdds } from './routingAddsFixtures.ts';

const lint = (d: Definition) =>
  lintDefinition(d, { runRoutingExamples: (def) => runRoutingExamples(def).filter((o) => !o.passed).map((o) => ({ exampleId: o.id, message: o.diff.join('; ') })) });

describe('routing-adds registry', () => {
  it('has routingAdds as a task kind that nobody may request', () => {
    expect(AI_TASK_KINDS).toContain('routingAdds');
    expect(REQUESTABLE_AI_TASK_KINDS).not.toContain('routingAdds');
    expect(AI_TASK_KINDS.filter((k) => k !== 'routingAdds')).toEqual([...REQUESTABLE_AI_TASK_KINDS]);
  });
});

describe('routing-adds lint rules', () => {
  it('passes a valid criterion and task (negative for every rule)', () => {
    const d = minimalDefinition();
    withValidAdds(d);
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
  });

  it('passes a multi-domain-free definition with no criteria and no task', () => {
    expect(lint(minimalDefinition())).toEqual({ errors: [], warnings: [] });
  });

  it('lets a criterion stand for no question', () => {
    const d = minimalDefinition();
    withValidAdds(d);
    d.routing.criteria = [criterion({ questionIds: [], negationIsEvidence: true })];
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
  });

  it('accepts a prerequisite on a known criterion, in a chain with no cycle', () => {
    const d = minimalDefinition();
    withValidAdds(d);
    d.routing.criteria = [criterion(), criterion({ id: 'c.b', requires: ['c.patient'] }), criterion({ id: 'c.c', requires: ['c.b', 'c.patient'] })];
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
  });

  it('accepts text of exactly 240 characters and maxItems 1 and 3', () => {
    for (const n of [1, 3]) {
      const d = minimalDefinition();
      withValidAdds(d);
      d.routing.criteria = [criterion({ text: 'x'.repeat(240) })];
      d.aiTasks.at(-1)!.maxItems = n;
      expect(lint(d)).toEqual({ errors: [], warnings: [] });
    }
  });

  it('does not require a task for criteria to be checked, nor criteria to lint a definition without the task', () => {
    const d = minimalDefinition();
    d.routing.criteria = [criterion(), criterion({ id: 'c.pm', domains: ['d2'], questionIds: [] })];
    expect(lint(d).errors.map((e) => e.rule)).toEqual(['routing-adds-criteria']);
  });

  it('accepts evidence terms on a required criterion, and exactly 40', () => {
    const d = minimalDefinition();
    withEvidence(d);
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
    d.routing.criteria![0]!.evidenceTerms = Array.from({ length: 40 }, (_, n) => `term ${n}`);
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
  });

  it('warns (no error) when a criterion has evidence terms but no other criterion requires it', () => {
    const d = minimalDefinition();
    withValidAdds(d);
    d.routing.criteria = [criterion({ evidenceTerms: ['patient'] })];
    const r = lint(d);
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.rule)).toEqual(['routing-adds-evidence-unused']);
  });

  it('accepts own evidence and counter terms, and exactly 40 own evidence terms', () => {
    const d = minimalDefinition();
    withValidAdds(d);
    d.routing.criteria![0]!.ownEvidenceTerms = ['vendor'];
    d.routing.criteria![0]!.ownCounterTerms = ['only our own'];
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
    d.routing.criteria![0]!.ownEvidenceTerms = Array.from({ length: 40 }, (_, n) => `term ${n}`);
    expect(lint(d)).toEqual({ errors: [], warnings: [] });
  });

  it.each(routingAddsCases.map((c) => [c.name, c] as const))('%s fires its rule', (_n, c) => {
    const d = minimalDefinition();
    c.mutate(d);
    const errors = lint(d).errors;
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.every((e) => e.rule === c.rule)).toBe(true);
    expect(errors[0]!.message.length).toBeGreaterThan(10);
    expect(errors[0]!.path).not.toBe('');
  });

  it('the task in the fixture builder is itself valid', () => {
    const d = minimalDefinition();
    d.routing.criteria = [criterion()];
    d.aiTasks.push(addsTask(d));
    expect(lint(d).errors).toEqual([]);
  });

  it('the IT request definition still lints clean with no criteria', () => {
    const d = structuredClone(IT_REQUEST_DEFINITION);
    expect(lint(d).errors).toEqual([]);
    expect([...lint(d).errors, ...lint(d).warnings].some((i) => i.rule.startsWith('routing-adds'))).toBe(false);
  });
});
