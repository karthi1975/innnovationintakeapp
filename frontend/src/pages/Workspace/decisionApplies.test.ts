import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/innovation';
import { describe, expect, it } from 'vitest';
import { withoutOldDecision } from './decisionApplies.ts';

const answers = { 'gov.body': 'eac', 'gov.decision': 'declined', 'gov.date': '2026-12-20', 'inn.title': 'Kept' };

describe('withoutOldDecision', () => {
  it('keeps the decision while the request is in the stage it led to', () => {
    expect(withoutOldDecision(INNOVATION_DEFINITION, 'decided', answers)).toEqual(answers);
  });

  it('drops the decision form answers after a reopen, and keeps the rest', () => {
    const shown = withoutOldDecision(INNOVATION_DEFINITION, 'assessment', answers);
    expect(shown['gov.decision']).toBeUndefined();
    expect(shown['gov.date']).toBeUndefined();
    expect(Object.keys(shown)).toContain('inn.title');
  });

  it('drops it for a request reopened and then disqualified', () => {
    const end = INNOVATION_DEFINITION.workflow.stages.find((s) => s.kind === 'terminal' && s.id !== 'decided')?.id ?? 'disqualified';
    expect(withoutOldDecision(INNOVATION_DEFINITION, end, answers)['gov.decision']).toBeUndefined();
  });

  it('while the request is in governance keeps the body it was sent to, and hides the outcome and date', () => {
    const shown = withoutOldDecision(INNOVATION_DEFINITION, 'governance', answers);
    expect(shown['gov.body']).toBe('eac');
    expect(shown['gov.decision']).toBeUndefined();
    expect(shown['gov.date']).toBeUndefined();
  });

  it('after a reopen the body is hidden too', () => {
    expect(withoutOldDecision(INNOVATION_DEFINITION, 'assessment', answers)['gov.body']).toBeUndefined();
  });
});
