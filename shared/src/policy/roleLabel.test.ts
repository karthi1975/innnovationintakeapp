import { describe, expect, it } from 'vitest';
import { INNOVATION_DEFINITION, IT_REQUEST_DEFINITION } from '../definitions/seed/index.ts';
import { evaluateTransition } from '../engine/workflow/index.ts';
import type { WorkflowSubmission } from '../engine/workflow/index.ts';
import { FOLLOW_UP_LABEL, followUpLabel } from './project.ts';
import { intakeRoleLabel, roleLabelOf, shownRoleLabel } from './roleLabel.ts';

describe('the intake role in words', () => {
  it('is the intake coordinator on an IT request and the business analyst on the older Innovation type', () => {
    expect(intakeRoleLabel(IT_REQUEST_DEFINITION)).toBe('Intake coordinator');
    expect(intakeRoleLabel(INNOVATION_DEFINITION)).toBe('Business analyst');
    expect(roleLabelOf(['ba'], [], [], intakeRoleLabel(IT_REQUEST_DEFINITION))).toBe('Intake coordinator');
    expect(roleLabelOf(['ba'], [])).toBe('Business analyst');
  });

  it('a label stored before reads right for the type, and any other label stays', () => {
    expect(shownRoleLabel(IT_REQUEST_DEFINITION, 'Business analyst')).toBe('Intake coordinator');
    expect(shownRoleLabel(INNOVATION_DEFINITION, 'Business analyst')).toBe('Business analyst');
    expect(shownRoleLabel(IT_REQUEST_DEFINITION, 'Security reviewer')).toBe('Security reviewer');
  });

  it('a follow-up question says who checked it', () => {
    expect(followUpLabel(IT_REQUEST_DEFINITION)).toBe('Drafted with AI and checked by the intake coordinator');
    expect(followUpLabel(INNOVATION_DEFINITION)).toBe(FOLLOW_UP_LABEL);
  });

  it('a refused step names the right role', () => {
    const sub = { stage: 'domainReview', submitter: { oid: 'o' }, domainReviews: [] } as unknown as WorkflowSubmission;
    const nobody = { oid: 'x', email: '', name: '', roles: ['submitter' as const] };
    const words = (def: typeof INNOVATION_DEFINITION): string => {
      const d = evaluateTransition(def, sub, nobody, 'toGovernance', {});
      return d.allowed ? '' : d.reasons.join(' ');
    };
    expect(words(IT_REQUEST_DEFINITION)).toContain('Only an intake coordinator or an administrator can do');
    expect(words(INNOVATION_DEFINITION)).toContain('Only a business analyst or an administrator can do');
  });
});
