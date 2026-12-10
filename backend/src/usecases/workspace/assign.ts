// PUT /api/submissions/{id}/assignee: "Assign to me", reassign, unassign (D-37, D-45). Assignment does not lock the
// request. Conditional on the version the client saw; two BAs racing on one version yield exactly one success.
import type { AssignRequest, AssignResponse } from '@intake/shared/api/workspace';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';
import type { WorkspaceDeps } from './deps.ts';

export async function assignRequest(deps: WorkspaceDeps, actor: AuthContext, id: string, input: AssignRequest): Promise<AssignResponse> {
  const { ws, flags } = await loadSubmission(deps, id);
  authorize('assignRequest', actor, { submission: ws });
  if (ws.version !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { currentVersion: ws.version, entity: 'submission' });
  }

  let target: { oid: string; name: string } | null;
  if (input.oid === null) target = null;
  else if (input.oid === actor.oid) target = { oid: actor.oid, name: actor.name };
  else if (input.name !== undefined && input.name.trim() !== '') target = { oid: input.oid, name: input.name.trim() };
  else throw invalid('Say who to assign this to.', { name: ["Send the person's name when assigning someone other than yourself."] });

  if (target?.oid === ws.assignee?.oid) return { version: ws.version, updatedAt: ws.updatedAt, assignee: ws.assignee ?? null };

  const now = deps.clock.now();
  const { assignee: _old, ...rest } = ws;
  void _old;
  const next = { ...rest, ...(target ? { assignee: target } : {}), updatedAt: now };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'assigned',
    visibility: 'staff',
    detail: { from: ws.assignee ?? null, to: target },
  };
  // Open flags are re-written in the same transaction so their attention item follows the new assignee.
  const touch = flags.filter((f) => f.status === 'open').map((f) => ({ flag: f, expectedVersion: f.version }));
  const committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, [event], touch);
  return { version: committed.version, updatedAt: now, assignee: target };
}
