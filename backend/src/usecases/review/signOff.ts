// Sign-off and its withdrawal (D-27). The rules (role, stage, stale, reason) are the workflow engine's; this file adds
// the version of the review the caller saw and the write, which touches only this domain's review, so two reviewers of
// different domains never conflict.
import type { ReviewChangeResponse, SignOffRequest, WithdrawSignOffRequest } from '@intake/shared/api/review';
import type { DomainId } from '@intake/shared/definitions/types';
import { applySignOff, applyWithdrawSignOff, type DomainReviewState } from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid } from '../../http/domainError.ts';
import { authorize, refusal } from '../submissions/access.ts';
import type { DoorAwareDeps } from '../submissions/response.ts';
import { autoAssignment } from './autoAssign.ts';
import { loadReviewForWrite, type ReviewScope } from './gate.ts';
import { buildReviewDetail } from './view.ts';

function stale(scope: ReviewScope): DomainError {
  return new DomainError('CONFLICT', 'This review changed since you loaded it. Reload and try again.', { currentVersion: scope.review.version ?? 0, entity: 'submission' });
}

async function write(deps: DoorAwareDeps, actor: AuthContext, scope: ReviewScope, domain: DomainId, applied: { submission: { domainReviews: DomainReviewState[] }; event: HistoryEvent }, auto = false): Promise<ReviewChangeResponse> {
  let next = applied.submission.domainReviews.find((r) => r.domain === domain) as DomainReviewState;
  const events = [applied.event];
  // D-77 (6): the first sign-off on an unassigned review takes it, in the same write. Someone already holding it keeps it.
  const taken = auto ? autoAssignment(deps, actor, scope.def, scope.ws, domain, next) : undefined;
  if (taken) {
    next = taken.review;
    events.push(taken.event);
  }
  const saved = await deps.submissionWriter.putDomainReview(scope.agg, { review: next, expectedVersion: scope.review.version ?? 0 }, events);
  const reviews = scope.ws.domainReviews.map((r) => (r.domain === domain ? ({ ...next, version: saved.version } as DomainReviewState) : r));
  return { review: buildReviewDetail(scope.def, { ...scope.ws, domainReviews: reviews }, actor, domain, reviews.find((r) => r.domain === domain) as DomainReviewState, scope.doors) };
}

export async function signOff(deps: DoorAwareDeps, actor: AuthContext, id: string, domain: DomainId, input: SignOffRequest): Promise<ReviewChangeResponse> {
  const scope = await loadReviewForWrite(deps, actor, id, domain);
  const { ws, def } = scope;
  authorize('signOff', actor, { def, submission: ws, domain });
  if ((scope.review.version ?? 0) !== input.expectedVersion) throw stale(scope);
  const comment = input.comment?.trim();
  const applied = applySignOff(def, ws, actor, domain, { comment }, { now: deps.clock.now(), eventId: deps.ids.ulid() }, scope.doors?.input, scope.doors?.options);
  if (!applied.ok) throw refusal(applied);
  return write(deps, actor, scope, domain, applied, true);
}

export async function withdrawSignOff(deps: DoorAwareDeps, actor: AuthContext, id: string, domain: DomainId, input: WithdrawSignOffRequest): Promise<ReviewChangeResponse> {
  const scope = await loadReviewForWrite(deps, actor, id, domain);
  const { ws, def } = scope;
  authorize('signOff', actor, { def, submission: ws, domain });
  if (input.reason.trim() === '') throw invalid('Say why you are withdrawing your sign-off.', { reason: ['Give a reason; the request owner can read it.'] });
  if ((scope.review.version ?? 0) !== input.expectedVersion) throw stale(scope);
  const applied = applyWithdrawSignOff(def, ws, actor, domain, { reason: input.reason }, { now: deps.clock.now(), eventId: deps.ids.ulid() });
  if (!applied.ok) throw refusal(applied);
  return write(deps, actor, scope, domain, applied);
}
