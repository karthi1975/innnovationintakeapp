// Who may touch which requirement, and the retry a door write gets when the store reports a lost race.
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import { submitterSeesOf, submitterStateReason, type PolicyAction, type PolicyContext } from '@intake/shared/policy/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { audienceFor, authorize } from '../submissions/access.ts';
import type { DoorDeps } from './deps.ts';
import { findRequirement, loadDoorScope, policyRequirementFor, statusOf, type DoorScope } from './scope.ts';
import { OWNER_CANNOT_READ, ownerCannotRead } from './shared.ts';

/** A write is attempted once and retried at most twice: each retry re-reads the request and the door items. */
export const MAX_RETRIES = 2;

export async function withRetry<T>(deps: DoorDeps, id: string, run: (scope: DoorScope) => Promise<T>, actor?: AuthContext): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const scope = await loadDoorScope(deps, id);
    try {
      return await run(scope);
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
      if (attempt >= MAX_RETRIES) {
        // The stored version moves on staff typing that is not committed, so the request owner is not told it.
        const tell = error.currentVersion !== undefined && !(actor !== undefined && audienceFor(actor, scope.ws) === 'submitter');
        throw new DomainError('CONFLICT', 'Other people are changing this at the same time. Reload and try again.', { ...(tell ? { currentVersion: error.currentVersion } : {}), entity: 'submission' });
      }
    }
  }
}

/**
 * The caller may read the doors of this request at all (else 403, before anything about the requirement is said),
 * the requirement exists (404), and the caller may do `action` with it: a wrong role is 403, the right role on work
 * that cannot be done now is 409 with the reason in words.
 */
export function guardRequirement(scope: DoorScope, actor: AuthContext, requirementId: string, action: PolicyAction, extra: Partial<PolicyContext> = {}): DoorRequirement {
  authorize('readDoors', actor, { submission: scope.ws });
  const r = findRequirement(scope, requirementId);
  try {
    authorize(action, actor, { def: scope.def, submission: scope.ws, requirement: policyRequirementFor(scope, r), ...extra });
  } catch (error) {
    throw error instanceof DomainError && audienceFor(actor, scope.ws) === 'submitter' ? sayAsOwner(scope, r, error) : error;
  }
  // Fail-safe (D-60): the owner does not answer, or ask AI to draft, a shared requirement whose answers they may not read.
  if ((action === 'saveDoorAnswers' || action === 'aiDoorDraft') && audienceFor(actor, scope.ws) === 'submitter' && ownerCannotRead(scope.def, r)) {
    throw new DomainError('REQUIREMENT_UNMET', OWNER_CANNOT_READ, { blockedBy: [OWNER_CANNOT_READ] });
  }
  return r;
}

/** A refusal as the owner may read it: the state's words ("Waived: why") are said the way the owner's overview says them. */
function sayAsOwner(scope: DoorScope, r: DoorRequirement, error: DomainError): DomainError {
  const st = statusOf(scope, r);
  const words = submitterStateReason(st.state, st.reason, submitterSeesOf(r));
  if (words === st.reason) return error;
  const say = (text: string): string => (text === st.reason ? words : text);
  const { blockedBy, ...rest } = error.extras;
  return new DomainError(error.code, say(error.message), { ...rest, ...(blockedBy !== undefined ? { blockedBy: blockedBy.map(say) } : {}) });
}

export const wrongKind = (what: string): DomainError => invalid(what, { requirementId: [what] });

/** A stale write to a requirement's progress item: the version the caller saw is not the stored one. */
export const staleProgress = (current: number): DomainError =>
  new DomainError('CONFLICT', 'This requirement changed since you loaded it. Reload and try again.', { currentVersion: current, entity: 'submission' });

export function baseEvent(deps: DoorDeps, actor: AuthContext, scope: DoorScope, action: string, r: DoorRequirement, over: Partial<HistoryEvent> = {}): HistoryEvent {
  return {
    id: deps.ids.ulid(),
    submissionId: scope.ws.id,
    typeId: scope.ws.typeId,
    at: deps.clock.now(),
    actor: { oid: actor.oid, name: actor.name },
    action,
    domain: r.domain,
    visibility: 'staff',
    ...over,
  };
}
