// "Assign to me" for a reviewer (D-45): takes or releases the review of their own domain. Does not lock anything:
// any reviewer of the domain can still sign off. Conditional on the review's version, like every review write.
import type { AssignReviewRequest, ReviewChangeResponse } from '@intake/shared/api/review';
import type { DomainId } from '@intake/shared/definitions/types';
import type { DomainReviewState } from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { authorize } from '../submissions/access.ts';
import type { DoorAwareDeps } from '../submissions/response.ts';
import { loadReviewForWrite } from './gate.ts';
import { buildReviewDetail } from './view.ts';

export async function assignReview(deps: DoorAwareDeps, actor: AuthContext, id: string, domain: DomainId, input: AssignReviewRequest): Promise<ReviewChangeResponse> {
  const scope = await loadReviewForWrite(deps, actor, id, domain);
  const { ws, def, review, doors } = scope;
  authorize('assignOwnDomainReview', actor, { def, submission: ws, domain });
  if (input.oid !== null && input.oid !== actor.oid) throw invalid('You can only take a review for yourself.', { oid: ['Send your own id to take this review, or null to let it go.'] });
  const stage = def.workflow.stages.find((s) => s.id === ws.stage);
  if (stage?.signOffOpen !== true || review.closedAt !== undefined) {
    const why = review.closedAt !== undefined ? 'This review is closed.' : `Reviews are not open while the request is in "${stage?.label ?? ws.stage}".`;
    throw new DomainError(review.closedAt !== undefined ? 'REQUIREMENT_UNMET' : 'WRONG_STAGE', why, { blockedBy: [why] });
  }
  if ((review.version ?? 0) !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'This review changed since you loaded it. Reload and try again.', { currentVersion: review.version ?? 0, entity: 'submission' });
  }
  if ((input.oid === null && review.assignee === undefined) || (input.oid !== null && review.assignee?.oid === input.oid)) {
    return { review: buildReviewDetail(def, ws, actor, domain, review, doors) };
  }

  const now = deps.clock.now();
  const { assignee: _old, ...rest } = review;
  void _old;
  const next: DomainReviewState = { ...rest, ...(input.oid !== null ? { assignee: { oid: actor.oid, name: actor.name, at: now } } : {}) };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'reviewAssigned',
    domain,
    visibility: 'staff',
    detail: { from: review.assignee ?? null, to: input.oid === null ? null : { oid: actor.oid, name: actor.name } },
  };
  const saved = await deps.submissionWriter.putDomainReview(scope.agg, { review: next, expectedVersion: review.version ?? 0 }, [event]);
  const reviews = ws.domainReviews.map((r) => (r.domain === domain ? ({ ...next, version: saved.version } as DomainReviewState) : r));
  return { review: buildReviewDetail(def, { ...ws, domainReviews: reviews }, actor, domain, reviews.find((r) => r.domain === domain) as DomainReviewState, doors) };
}
