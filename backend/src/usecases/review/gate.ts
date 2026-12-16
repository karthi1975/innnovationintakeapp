// Loading a request for one domain's reviewer. A reviewer reaches a request only through a review that is open for
// their own domain; anything else is 403, never a hint that the request exists.
import type { DomainId } from '@intake/shared/definitions/types';
import type { DomainReviewState } from '@intake/shared/engine/workflow/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { forbidden, notFound } from '../../http/domainError.ts';
import type { DoorScope } from '../doors/scope.ts';
import { authorize, loadSubmission, type LoadedSubmission } from '../submissions/access.ts';
import { loadDoorScopeFor, type DoorAwareDeps } from '../submissions/response.ts';
import { isRemovedReview } from './removed.ts';

export interface ReviewScope extends LoadedSubmission {
  review: DomainReviewState;
  /** The request's door state; absent when the request type has no door requirements (nothing was read). */
  doors?: DoorScope;
}

/** The scope, with the door state when the request type has door requirements. */
async function withDoors(deps: DoorAwareDeps, loaded: LoadedSubmission, review: DomainReviewState): Promise<ReviewScope> {
  const doors = await loadDoorScopeFor(deps, loaded);
  return { ...loaded, review, ...(doors !== undefined ? { doors } : {}) };
}

/** One sentence for every refusal of a reviewer who has no review on the request (and it does not say whether the request exists). */
export const NOT_YOURS = "You don't have access to do this.";

export const isStaff = (actor: AuthContext): boolean => actor.roles.includes('ba') || actor.roles.includes('admin');

/** For the review page: a BA or admin, or the reviewer of this domain whose review is still part of the request. */
export async function loadReviewForRead(deps: DoorAwareDeps, actor: AuthContext, id: string, domain: DomainId): Promise<ReviewScope> {
  const loaded = await loadSubmission(deps, id);
  if (!loaded.def.domains.some((d) => d.id === domain)) throw notFound('That review domain does not exist.');
  authorize('domainQueue', actor, { domain });
  const review = loaded.ws.domainReviews.find((r) => r.domain === domain);
  if (!isStaff(actor)) {
    authorize('readSubmission', actor, { submission: loaded.ws });
    if (!review || isRemovedReview(loaded.ws, review)) throw forbidden(NOT_YOURS);
  }
  if (!review) throw notFound('That domain has not been asked to review this request.');
  return withDoors(deps, loaded, review);
}

/** For a write: the review must exist and still be part of the request; who may write is the caller's `can()`. */
export async function loadReviewForWrite(deps: DoorAwareDeps, actor: AuthContext, id: string, domain: DomainId): Promise<ReviewScope> {
  const loaded = await loadSubmission(deps, id);
  if (!loaded.def.domains.some((d) => d.id === domain)) throw notFound('That review domain does not exist.');
  const review = loaded.ws.domainReviews.find((r) => r.domain === domain);
  if (!review || isRemovedReview(loaded.ws, review)) throw forbidden(NOT_YOURS);
  return withDoors(deps, loaded, review);
}
