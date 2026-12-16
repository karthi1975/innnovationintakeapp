// Automatic assignment (D-77 item 6, amends D-37 and D-45): when nobody holds a domain review, the reviewer of that domain
// who makes the first save of a domain answer, or the sign-off, becomes the assignee in that same write. Nothing changes when
// someone already holds it (no silent takeover). Who may become assignee is exactly who may use "Assign to me":
// `can('assignOwnDomainReview')`, so a coordinator or admin acting on the page never does. History records it as automatic.
import type { Definition, DomainId } from '@intake/shared/definitions/types';
import type { DomainReviewState, WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { can } from '@intake/shared/policy/index';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext, HistoryEvent, SubmissionAggregate } from '@intake/shared/ports/models';
import type { SubmissionDeps } from '../submissions/deps.ts';

/** The review with the actor as assignee and the history event for it, or undefined when nothing should change. */
export function autoAssignment(
  deps: Pick<SubmissionDeps, 'clock' | 'ids'>,
  actor: AuthContext,
  def: Definition,
  ws: WorkflowSubmission,
  domain: DomainId,
  review: DomainReviewState,
): { review: DomainReviewState; event: HistoryEvent } | undefined {
  if (review.assignee !== undefined || review.closedAt !== undefined) return undefined;
  if (ws.stage === undefined || def.workflow.stages.find((s) => s.id === ws.stage)?.signOffOpen !== true) return undefined;
  if (!can('assignOwnDomainReview', actor, { def, submission: ws, domain }).allowed) return undefined;
  const now = deps.clock.now();
  return {
    review: { ...review, assignee: { oid: actor.oid, name: actor.name, at: now } },
    event: {
      id: deps.ids.ulid(),
      submissionId: ws.id,
      typeId: ws.typeId,
      at: now,
      actor: { oid: actor.oid, name: actor.name },
      action: 'reviewAssigned',
      domain,
      visibility: 'staff',
      detail: { from: null, to: { oid: actor.oid, name: actor.name }, automatic: true },
    },
  };
}

/**
 * After a staff save of a domain's door answers: take the review when nobody holds it. A convenience, never a reason to fail
 * the save that already succeeded: if the review or the request moved in the meantime the assignment is skipped.
 */
export async function autoAssignOnSave(deps: SubmissionDeps, actor: AuthContext, scope: { agg: SubmissionAggregate; def: Definition; ws: WorkflowSubmission }, domain: DomainId): Promise<void> {
  const review = scope.ws.domainReviews.find((r) => r.domain === domain);
  if (!review) return;
  const auto = autoAssignment(deps, actor, scope.def, scope.ws, domain, review);
  if (!auto) return;
  try {
    await deps.submissionWriter.putDomainReview(scope.agg, { review: auto.review, expectedVersion: review.version ?? 0 }, [auto.event]);
  } catch (error) {
    if (!(error instanceof ConflictError)) throw error;
  }
}
