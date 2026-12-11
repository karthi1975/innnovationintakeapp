// What the policy needs to know about one door requirement for one request (ARCH-door-requirements section 7).
// The use-case builds it from the door engine's state, so the policy stays a pure function of plain data.
import type { DomainId, Stage } from '../definitions/types.ts';
import type { DoorRequirement, ResponsibleRole } from '../definitions/doors.ts';
import type { RequirementStatus } from '../engine/doors/types.ts';

export interface PolicyRequirement {
  domain: DomainId;
  /** `null` = not decided: nobody is responsible. */
  responsible: readonly ResponsibleRole[] | null;
  /** Absent = Workable (applies, stage in `openIn`, not waived). Otherwise why not, in words, with the 409 code. */
  blocked?: { code: 'WRONG_STAGE' | 'REQUIREMENT_UNMET'; reason: string } | undefined;
  /** The requirement applies to this request (or may apply). Waiving needs it. */
  applicable?: boolean | undefined;
  /** `requiredDocument` only. */
  allowRecordedElsewhere?: boolean | null | undefined;
  submitterSees?: 'nothing' | 'status' | 'statusAndContent' | null | undefined;
}

/** Build the policy's view of a requirement from its definition, its engine status and the request's current stage. */
export function policyRequirementOf(r: DoorRequirement, status: Pick<RequirementStatus, 'applicable' | 'state' | 'reason'>, stage: string, stages: readonly Pick<Stage, 'id' | 'label'>[]): PolicyRequirement {
  let blocked: PolicyRequirement['blocked'];
  const open = r.settings.openIn;
  if (!status.applicable) blocked = { code: 'REQUIREMENT_UNMET', reason: status.reason };
  else if (status.state === 'waived') blocked = { code: 'REQUIREMENT_UNMET', reason: status.reason };
  else if (open === null || !open.includes(stage)) {
    const first = open?.[0];
    const label = first === undefined ? undefined : (stages.find((s) => s.id === first)?.label ?? first);
    blocked = { code: 'WRONG_STAGE', reason: label === undefined ? 'Not open at any stage yet' : `Opens at ${label}` };
  }
  return {
    domain: r.domain,
    responsible: r.settings.responsible,
    ...(blocked ? { blocked } : {}),
    applicable: status.applicable,
    ...(r.kind === 'requiredDocument' ? { allowRecordedElsewhere: r.allowRecordedElsewhere } : {}),
    submitterSees: r.settings.submitterSees,
  };
}
