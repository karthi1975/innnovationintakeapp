// POST /api/submissions/{id}/follow-ups/{fid}/withdraw: the analyst takes back an approved follow-up that was not sent. It is kept
// on the request as `withdrawn` (so the history stays whole), is never sent and the submitter never sees it. A sent one is the
// submitter's now and cannot be taken back.
import type { FollowUpsResponse, WithdrawFollowUpRequest } from '@intake/shared/api/followUps';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import type { AiDeps } from '../ai/deps.ts';
import { staleVersion } from '../ai/staffDecision.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';
import { followUpsView } from './view.ts';

export async function withdrawFollowUp(deps: AiDeps, actor: AuthContext, id: string, followUpId: string, input: WithdrawFollowUpRequest): Promise<FollowUpsResponse> {
  const { ws, def } = await loadSubmission(deps, id);
  authorize('withdrawFollowUp', actor, { def, submission: ws });
  if (ws.version !== input.expectedVersion) throw staleVersion(ws.version);
  const current = ws.followUps.find((f) => f.id === followUpId);
  if (!current || current.status === 'withdrawn') throw notFound('That follow-up question was not found.');
  if (current.status !== 'approved') {
    const why = 'That question was already sent to the submitter, so it cannot be withdrawn.';
    throw new DomainError('REQUIREMENT_UNMET', why, { blockedBy: [why] });
  }
  const now = deps.clock.now();
  const next = { ...ws, followUps: ws.followUps.map((f) => (f.id === current.id ? { ...f, status: 'withdrawn' as const } : f)), updatedAt: now };
  const event = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'followUp.withdrawn',
    visibility: 'staff' as const,
    detail: { followUpId: current.id },
  };
  await deps.submissionWriter.commit(toAggregate(next), ws.version, [event]);
  const after = await loadSubmission(deps, id);
  return followUpsView(deps, after.def, after.ws);
}
