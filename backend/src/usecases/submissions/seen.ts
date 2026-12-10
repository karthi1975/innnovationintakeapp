// POST /api/submissions/{id}/seen: the owner has seen the decision; clears its attention item.
import type { SeenRequest, SeenResponse } from '@intake/shared/api/submissions';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, forbidden } from '../../http/domainError.ts';
import { loadSubmission, toAggregate } from './access.ts';
import type { SubmissionDeps } from './deps.ts';

export async function markSeen(deps: SubmissionDeps, actor: AuthContext, id: string, input: SeenRequest): Promise<SeenResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  if (ws.submitter.oid !== actor.oid) throw forbidden("Only the person who submitted a request can mark its decision as seen.");
  const stage = def.workflow.stages.find((s) => s.id === ws.stage);
  if (stage?.kind !== 'terminal') {
    const why = 'There is no decision to mark as seen yet. The request is still in progress.';
    throw new DomainError('WRONG_STAGE', why, { blockedBy: [why] });
  }
  if (ws.decisionSeenAt !== undefined) return { version: ws.version, decisionSeenAt: ws.decisionSeenAt };
  if (input.expectedVersion !== undefined && input.expectedVersion !== ws.version) {
    throw new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { currentVersion: ws.version, entity: 'submission' });
  }
  const now = deps.clock.now();
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'decisionSeen',
    visibility: 'staff',
  };
  // `updatedAt` stays put: reading a decision must not reorder "my requests".
  const committed = await deps.submissionWriter.commit(toAggregate({ ...ws, decisionSeenAt: now }), ws.version, [event]);
  return { version: committed.version, decisionSeenAt: now };
}
