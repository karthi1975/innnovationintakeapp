// Who may touch which requirement, and the retry a door write gets when the store reports a lost race.
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { PolicyAction, PolicyContext } from '@intake/shared/policy/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { authorize } from '../submissions/access.ts';
import type { DoorDeps } from './deps.ts';
import { findRequirement, loadDoorScope, policyRequirementFor, type DoorScope } from './scope.ts';

/** A write is attempted once and retried at most twice: each retry re-reads the request and the door items. */
export const MAX_RETRIES = 2;

export async function withRetry<T>(deps: DoorDeps, id: string, run: (scope: DoorScope) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const scope = await loadDoorScope(deps, id);
    try {
      return await run(scope);
    } catch (error) {
      if (!(error instanceof ConflictError)) throw error;
      if (attempt >= MAX_RETRIES) {
        throw new DomainError('CONFLICT', 'Other people are changing this at the same time. Reload and try again.', { ...(error.currentVersion !== undefined ? { currentVersion: error.currentVersion } : {}), entity: 'submission' });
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
  authorize(action, actor, { def: scope.def, submission: scope.ws, requirement: policyRequirementFor(scope, r), ...extra });
  return r;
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
