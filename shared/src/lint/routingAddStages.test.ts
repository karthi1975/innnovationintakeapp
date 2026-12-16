// The stages where the coordinator may only ADD a domain (D-77, ADR-R7) are data on the workflow: they must name real stages.
import { describe, expect, it } from 'vitest';
import { lintDefinition } from './index.ts';
import { minimalDefinition } from './minimalDefinition.ts';

describe('workflow.routingAddStages', () => {
  it('passes when every listed stage exists', () => {
    const d = minimalDefinition();
    d.workflow.routingAddStages = [d.workflow.stages[1]!.id];
    expect(lintDefinition(d).errors.filter((e) => e.path.startsWith('workflow.routingAddStages'))).toEqual([]);
  });

  it('is an unknown-stage error for a stage that does not exist, naming it', () => {
    const d = minimalDefinition();
    d.workflow.routingAddStages = ['nowhere'];
    const errors = lintDefinition(d).errors.filter((e) => e.rule === 'unknown-stage' && e.path === 'workflow.routingAddStages[0]');
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toContain('"nowhere"');
  });
});
