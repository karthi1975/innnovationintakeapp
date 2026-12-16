// The combined insights for governance on the IT request (ARCH-ai-assistance 2.5, IR-A27): a data variant over every other layer.
import { describe, expect, it } from 'vitest';
import { runRoutingExamples } from '../../engine/routing/examples.ts';
import { lintDefinition } from '../../lint/lint.ts';
import type { RunRoutingExamples } from '../../lint/types.ts';
import { IT_REQUEST_DEFINITION } from './itRequest.ts';
import { IT_REQUEST_INSIGHTS_TASK, itRequestVariant, withInsights, type ItRequestVariantOptions } from './itRequestAi.ts';

const examplesRunner: RunRoutingExamples = (d) =>
  runRoutingExamples(d)
    .filter((o) => !o.passed)
    .map((o) => ({ exampleId: o.id, message: o.diff.join('; ') }));

const BOOLS = [false, true];
const ALL: ItRequestVariantOptions[] = [];
for (const ai of BOOLS) for (const checksAi of BOOLS) for (const brief of BOOLS) for (const insights of BOOLS) ALL.push({ ai, checksAi, brief, insights });
const ALLOWED = ALL.filter((o) => !(o.ai === true && o.checksAi === true));

describe('itRequestVariant with insights', () => {
  it('has twelve allowed combinations of the four switches, and each one passes the definition lint with no new warning', () => {
    expect(ALLOWED).toHaveLength(12);
    const baseWarnings = lintDefinition(IT_REQUEST_DEFINITION, { runRoutingExamples: examplesRunner }).warnings;
    for (const options of ALLOWED) {
      const result = lintDefinition(itRequestVariant(options), { runRoutingExamples: examplesRunner });
      expect(result.errors, JSON.stringify(options)).toEqual([]);
      expect(result.warnings, JSON.stringify(options)).toEqual(baseWarnings);
    }
  });

  it('keeps rejecting AI together with the checks AI, with insights on or off', () => {
    for (const insights of BOOLS) expect(() => itRequestVariant({ ai: true, checksAi: true, insights })).toThrow(/cannot be combined/);
  });

  it('adds exactly one committeeSummary task per the doc, and only when asked', () => {
    for (const options of ALLOWED) {
      const tasks = itRequestVariant(options).aiTasks.filter((t) => t.kind === 'committeeSummary');
      expect(tasks, JSON.stringify(options)).toEqual(options.insights === true ? [IT_REQUEST_INSIGHTS_TASK] : []);
    }
    expect(IT_REQUEST_INSIGHTS_TASK).toMatchObject({ roles: ['ba', 'admin'], stages: ['governance'], sourceViewIds: ['round1'], insights: true, deadline: { attemptMs: 30_000, retries: 1 } });
  });

  it('with nothing on, the default definition is returned unchanged', () => {
    expect(itRequestVariant({ insights: false })).toBe(IT_REQUEST_DEFINITION);
    expect(IT_REQUEST_DEFINITION.aiTasks).toEqual([]);
  });

  it('changes nothing but the AI tasks, and never touches the base object', () => {
    const before = JSON.stringify(IT_REQUEST_DEFINITION);
    const out = withInsights(IT_REQUEST_DEFINITION);
    expect(JSON.stringify(IT_REQUEST_DEFINITION)).toBe(before);
    expect({ ...out, aiTasks: [] }).toEqual(IT_REQUEST_DEFINITION);
  });
});
