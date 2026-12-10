// Loading a request for one domain's reviewer. A reviewer reaches a request only through a review that is open for
// their own domain; anything else is 403, never a hint that the request exists.
import type { DomainId } from '@intake/shared/definitions/types';
import type { DomainReviewState } from '@intake/shared/engine/workflow/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { forbidden, notFound } from '../../http/domainError.ts';
import { authorize, loadSubmission, type LoadedSubmission } from '../submissions/access.ts';
import type { ReviewDeps } from './deps.ts';
import { isRemovedReview } from './removed.ts';

export interface ReviewScope extends LoadedSubmission {
  review: DomainReviewState;
}

export const NOT_YOURS = 'This request is not routed to your domain.';

export const isStaff = (actor: AuthContext): boolean => actor.roles.includes('ba') || actor.roles.includes('admin');

/** For the review page: a BA or admin, or the reviewer of this domain whose review is still part of the request. */
export async function loadReviewForRead(deps: ReviewDeps, actor: AuthContext, id: string, domain: DomainId): Promise<ReviewScope> {
  const loaded = await loadSubmission(deps, id);
  if (!loaded.def.domains.some((d) => d.id === domain)) throw notFound('That review domain does not exist.');
  authorize('domainQueue', actor, { domain });
  const review = loaded.ws.domainReviews.find((r) => r.domain === domain);
  if (!isStaff(actor)) {
    authorize('readSubmission', actor, { submission: loaded.ws });
    if (!review || isRemovedReview(loaded.ws, review)) throw forbidden(NOT_YOURS);
  }
  if (!review) throw notFound('That domain has not been asked to review this request.');
  return { ...loaded, review };
}

/** For a write: the review must exist and still be part of the request; who may write is the caller's `can()`. */
export async function loadReviewForWrite(deps: ReviewDeps, actor: AuthContext, id: string, domain: DomainId): Promise<ReviewScope> {
  const loaded = await loadSubmission(deps, id);
  if (!loaded.def.domains.some((d) => d.id === domain)) throw notFound('That review domain does not exist.');
  const review = loaded.ws.domainReviews.find((r) => r.domain === domain);
  if (!review || isRemovedReview(loaded.ws, review)) throw forbidden(NOT_YOURS);
  return { ...loaded, review };
}
