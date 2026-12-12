// Writes to a requirement's own progress item: the outside form's tracking, a waiver, "kept outside the app".
// Each is conditional on the progress version the caller saw (`expectedVersion`; 0 = nothing stored yet).
import type { DoorChangeResponse, RecordElsewhereRequest, UpdateExternalFormRequest, WaiveRequirementRequest } from '@intake/shared/api/doors';
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { RequirementProgress } from '@intake/shared/engine/doors/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import type { DoorDeps } from './deps.ts';
import { baseEvent, guardRequirement, staleProgress, withRetry, wrongKind } from './gate.ts';
import { buildScope, statusOf, type DoorScope } from './scope.ts';
import { requirementView } from './view.ts';

const MAX_REFERENCE = 40;
const MAX_NOTES = 1000;
const MAX_LOCATION = 200;

/** The stored progress, or an empty one for a requirement nobody has acted on yet. */
function currentProgress(scope: DoorScope, r: DoorRequirement): RequirementProgress {
  return scope.state.progress.find((p) => p.requirementId === r.id) ?? { requirementId: r.id, domain: r.domain, version: 0 };
}

function checkVersion(current: RequirementProgress, expected: number): void {
  if (current.version !== expected) throw staleProgress(current.version);
}

async function write(deps: DoorDeps, actor: AuthContext, scope: DoorScope, r: DoorRequirement, next: RequirementProgress, event: HistoryEvent): Promise<DoorChangeResponse> {
  const saved = await deps.doors.putProgress(scope.agg, { progress: next, expectedVersion: next.version }, [event]);
  const fresh = await buildScope(deps, scope, { ...scope.state, progress: [...scope.state.progress.filter((p) => p.requirementId !== r.id), saved] });
  return { requirement: requirementView(fresh, actor, r) };
}

const stamp = (actor: AuthContext) => ({ oid: actor.oid, name: actor.name });

export async function updateExternalForm(deps: DoorDeps, actor: AuthContext, id: string, requirementId: string, input: UpdateExternalFormRequest): Promise<DoorChangeResponse> {
  return withRetry(deps, id, async (scope) => {
    const r = guardRequirement(scope, actor, requirementId, 'updateExternalForm');
    if (r.kind !== 'externalForm') throw wrongKind('This requirement is not a form kept in another system.');
    if (!r.statusOptions.some((o) => o.id === input.statusId)) throw invalid('That status is not one of this form’s statuses.', { statusId: ['Choose one of the statuses in the list.'] });
    const reference = input.reference?.trim();
    const notes = input.notes?.trim();
    const link = input.link?.trim();
    if (reference !== undefined && reference.length > MAX_REFERENCE) throw invalid('That reference is too long.', { reference: [`Use at most ${MAX_REFERENCE} characters.`] });
    if (notes !== undefined && notes.length > MAX_NOTES) throw invalid('Those notes are too long.', { notes: [`Use at most ${MAX_NOTES} characters.`] });
    const cur = currentProgress(scope, r);
    checkVersion(cur, input.expectedVersion);
    const now = deps.clock.now();
    const next: RequirementProgress = {
      ...cur,
      externalForm: {
        statusId: input.statusId,
        ...(reference ? { reference } : {}),
        ...(link ? { link } : {}),
        ...(notes ? { notes } : {}),
        by: stamp(actor),
        at: now,
      },
    };
    // Ids and the status only: the reference, link and notes are not copied into the history.
    const event = baseEvent(deps, actor, scope, 'door.formUpdated', r, { at: now, detail: { requirementId: r.id, statusId: input.statusId } });
    return write(deps, actor, scope, r, next, event);
  });
}

async function waiveOrRestore(deps: DoorDeps, actor: AuthContext, id: string, requirementId: string, input: WaiveRequirementRequest, restore: boolean): Promise<DoorChangeResponse> {
  return withRetry(deps, id, async (scope) => {
    // Who first (a wrong role is 403 whatever was typed); the reason is checked once the caller is known to be allowed.
    const r = guardRequirement(scope, actor, requirementId, 'waiveRequirement', { reason: 'placeholder' });
    const reason = input.reason.trim();
    if (reason === '') throw invalid('Say why.', { reason: [restore ? 'Give a reason for restoring this requirement.' : 'Give a reason for waiving this requirement.'] });
    const cur = currentProgress(scope, r);
    checkVersion(cur, input.expectedVersion);
    const waived = statusOf(scope, r).state === 'waived';
    if (!restore && waived) throw new DomainError('REQUIREMENT_UNMET', 'This requirement is already waived.', { blockedBy: ['This requirement is already waived.'] });
    if (restore && cur.waiver === undefined) throw new DomainError('REQUIREMENT_UNMET', 'This requirement is not waived.', { blockedBy: ['This requirement is not waived.'] });
    const now = deps.clock.now();
    const { waiver: _w, ...rest } = cur;
    void _w;
    const next: RequirementProgress = restore ? rest : { ...rest, waiver: { reason, by: stamp(actor), at: now } };
    const sees = r.settings.submitterSees;
    // `nothing`: staff only. `status`: the owner reads that it happened, not why and not by whom. `statusAndContent`: the reason too.
    const shown = sees === 'status' || sees === 'statusAndContent';
    const content = sees === 'statusAndContent';
    const event = baseEvent(deps, actor, scope, restore ? 'door.unwaived' : 'door.waived', r, {
      at: now,
      reason,
      visibility: shown ? 'all' : 'staff',
      detail: { requirementId: r.id, reasonVisibleToSubmitter: content, ...(shown && !content ? { identityVisibleToSubmitter: false } : {}) },
    });
    return write(deps, actor, scope, r, next, event);
  });
}

export const waiveRequirement = (deps: DoorDeps, actor: AuthContext, id: string, requirementId: string, input: WaiveRequirementRequest): Promise<DoorChangeResponse> =>
  waiveOrRestore(deps, actor, id, requirementId, input, false);

export const unwaiveRequirement = (deps: DoorDeps, actor: AuthContext, id: string, requirementId: string, input: WaiveRequirementRequest): Promise<DoorChangeResponse> =>
  waiveOrRestore(deps, actor, id, requirementId, input, true);

export async function recordElsewhere(deps: DoorDeps, actor: AuthContext, id: string, requirementId: string, input: RecordElsewhereRequest): Promise<DoorChangeResponse> {
  return withRetry(deps, id, async (scope) => {
    const r = guardRequirement(scope, actor, requirementId, 'recordElsewhere');
    if (r.kind !== 'requiredDocument') throw wrongKind('This requirement is not a document that has to be attached.');
    const location = input.location.trim();
    const reason = input.reason.trim();
    const fieldErrors: Record<string, string[]> = {};
    if (location === '') fieldErrors['location'] = ['Say where it is kept.'];
    else if (location.length > MAX_LOCATION) fieldErrors['location'] = [`Use at most ${MAX_LOCATION} characters.`];
    if (reason === '') fieldErrors['reason'] = ['Say why it is kept outside the app.'];
    if (Object.keys(fieldErrors).length > 0) throw invalid('Say where it is kept and why.', fieldErrors);
    const cur = currentProgress(scope, r);
    checkVersion(cur, input.expectedVersion);
    const now = deps.clock.now();
    const next: RequirementProgress = { ...cur, recordedElsewhere: { location, reason, by: stamp(actor), at: now } };
    const event = baseEvent(deps, actor, scope, 'door.recordedElsewhere', r, { at: now, reason, detail: { requirementId: r.id } });
    return write(deps, actor, scope, r, next, event);
  });
}
