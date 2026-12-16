// UX-5: the refusal to change routing names the stage by its label, never by its internal id.
import { describe, expect, it } from 'vitest';
import { def } from '../engine/workflow/fixture.ts';
import type { Definition } from '../definitions/types.ts';
import { can, type PolicySubmission } from './index.ts';

const ba = { oid: 'ba-1', name: 'Test Coordinator', roles: ['ba'], email: 'ba@example.test' };
const admin = { oid: 'ad-1', name: 'Test Admin', roles: ['admin'], email: 'ad@example.test' };
const sub = (stage: string): PolicySubmission => ({ stage, stageEnteredAt: '2026-01-05T09:00:00.000Z', submitter: { oid: 'owner-1' }, domainReviews: [] });
const noAssessment = { ...def, workflow: { ...def.workflow, stages: [...def.workflow.stages.filter((s) => s.id !== 'assessment'), ...(def.workflow.stages.some((s) => s.id === 'triage') ? [] : [{ ...def.workflow.stages[0]!, id: 'triage', label: 'With the intake coordinator' }])] } } as unknown as Definition;

describe('routingOverride wrong-stage message', () => {
  it('names the routing stage by its label', () => {
    const triage = noAssessment.workflow.stages.find((s) => s.id === 'triage')!;
    const d = can('routingOverride', ba, { submission: sub('domainReview'), def: noAssessment, reason: 'because' });
    expect(d).toMatchObject({ allowed: false, code: 'WRONG_STAGE' });
    const text = (d as { reasons: string[] }).reasons[0]!;
    expect(text).toBe(`Routing can only be changed at the stage "${triage.label}".`);
    expect(text).not.toContain('"triage"');
  });

  it('staff only: a requester or reviewer is refused as before, an admin may route in any stage', () => {
    const outsider = { oid: 'owner-1', name: 'Requester', roles: ['submitter'], email: 'rq@example.test' };
    expect(can('routingOverride', outsider, { submission: sub('triage'), def: noAssessment, reason: 'r' })).toMatchObject({ allowed: false, code: 'FORBIDDEN' });
    expect(can('routingOverride', admin, { submission: sub('domainReview'), def: noAssessment, reason: 'r' })).toEqual({ allowed: true });
  });
});
