// The domain brief on each IT domain's door (IR-A22): a data variant that composes with the two AI layers.
import { describe, expect, it } from 'vitest';
import { runRoutingExamples } from '../../engine/routing/examples.ts';
import { lintDefinition } from '../../lint/lint.ts';
import type { RunRoutingExamples } from '../../lint/types.ts';
import { IT_REQUEST_DEFINITION } from './itRequest.ts';
import { IT_REQUEST_AI_DEFINITION, IT_REQUEST_CHECKS_AI_DEFINITION, itRequestVariant, withBrief } from './itRequestAi.ts';
import { DOOR_REQUIREMENTS, doorViewId } from './itRequestDomainSets.ts';

const examplesRunner: RunRoutingExamples = (d) =>
  runRoutingExamples(d)
    .filter((o) => !o.passed)
    .map((o) => ({ exampleId: o.id, message: o.diff.join('; ') }));

const COMBINATIONS = [
  { name: 'nothing', options: {} },
  { name: 'AI', options: { ai: true } },
  { name: 'checks AI', options: { checksAi: true } },
  { name: 'brief', options: { brief: true } },
  { name: 'AI and brief', options: { ai: true, brief: true } },
  { name: 'checks AI and brief', options: { checksAi: true, brief: true } },
] as const;

describe('itRequestVariant: the three layers compose over the base definition', () => {
  it.each(COMBINATIONS)('$name: the definition lint passes', ({ options }) => {
    const result = lintDefinition(itRequestVariant(options), { runRoutingExamples: examplesRunner });
    expect(result.errors).toEqual([]);
    // The warnings are the base definition's own (door contacts); no layer adds one.
    expect(result.warnings).toEqual(lintDefinition(IT_REQUEST_DEFINITION, { runRoutingExamples: examplesRunner }).warnings);
  });

  it('with nothing on it is the default definition itself, byte for byte', () => {
    expect(itRequestVariant()).toBe(IT_REQUEST_DEFINITION);
    expect(JSON.stringify(itRequestVariant({}))).toBe(JSON.stringify(IT_REQUEST_DEFINITION));
    expect(IT_REQUEST_DEFINITION.aiTasks).toEqual([]);
  });

  it('without the brief it is exactly the AI variant or the checks variant, unchanged', () => {
    expect(itRequestVariant({ ai: true })).toBe(IT_REQUEST_AI_DEFINITION);
    expect(itRequestVariant({ checksAi: true })).toBe(IT_REQUEST_CHECKS_AI_DEFINITION);
  });

  it('the suggested-answers variant and the checks variant cannot be combined', () => {
    expect(() => itRequestVariant({ ai: true, checksAi: true })).toThrow(/cannot be combined/);
  });

  it('gives each of the nine IT domains one version 2 door draft with retrieval, for staff only', () => {
    const brief = itRequestVariant({ brief: true });
    const tasks = brief.aiTasks.filter((t) => t.kind === 'doorDraft');
    expect(tasks).toHaveLength(9);
    expect(brief.aiTasks).toHaveLength(9);
    for (const t of tasks) {
      const domain = t.domains![0]!;
      expect(t.domains).toEqual([domain]);
      expect(t.version).toBe(2);
      expect(t.retrieval).toEqual({ corpusId: 'requests', maxItems: 3 });
      expect(t.targetViewId).toBe(doorViewId(domain));
      expect(t.roles).not.toContain('submitter');
      expect(t.stages).toEqual(['domainReview']);
    }
    expect(tasks.map((t) => t.domains![0]).sort()).toEqual(DOOR_REQUIREMENTS.map((r) => r.domain).sort());
    expect(brief.retrieval?.corpora.map((c) => c.id)).toContain('requests');
  });

  it('with AI or checks AI the brief tasks come after that layer\'s own task, which is kept as is', () => {
    const ai = itRequestVariant({ ai: true, brief: true });
    expect(ai.aiTasks[0]).toEqual(IT_REQUEST_AI_DEFINITION.aiTasks[0]);
    expect(ai.aiTasks).toHaveLength(10);
    expect(ai.questions).toEqual(IT_REQUEST_AI_DEFINITION.questions);
    const checks = itRequestVariant({ checksAi: true, brief: true });
    expect(checks.aiTasks[0]).toEqual(IT_REQUEST_CHECKS_AI_DEFINITION.aiTasks[0]);
    expect(checks.aiTasks).toHaveLength(10);
    expect(checks.questions).toEqual(IT_REQUEST_CHECKS_AI_DEFINITION.questions);
  });

  it('the brief changes nothing but the AI tasks, and never touches the base object', () => {
    const before = JSON.stringify(IT_REQUEST_DEFINITION);
    const out = withBrief(IT_REQUEST_DEFINITION);
    expect(JSON.stringify(IT_REQUEST_DEFINITION)).toBe(before);
    expect({ ...out, aiTasks: [] }).toEqual(IT_REQUEST_DEFINITION);
  });
});
