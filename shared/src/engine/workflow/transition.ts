// The one authority for transitions (ARCH "One authority for transitions"). Pure: the server calls it before
// every write and the browser calls it to explain why a button is disabled.
import type { StageId, Transition } from '../../definitions/types.ts';
import { COORDINATOR_LABEL, intakeRoleLabel } from '../../policy/roleLabel.ts';
import { gatingReasons } from '../doors/doors.ts';
import type { DoorsInput, StateOptions } from '../doors/types.ts';
import type { AuthContext, HistoryEvent } from '../../ports/models.ts';
import { omit } from './omit.ts';
import { unmetReasons } from './requirements.ts';
import { actorMayRun } from './roles.ts';
import { signOffHash } from './signoff.ts';
import { routingOf } from './state.ts';
import type { ApplyContext, DomainReviewState, Refusal, TransitionDecision, TransitionInput, WorkflowEngineDef, WorkflowSubmission } from './types.ts';

const refuse = (code: Refusal['code'], ...reasons: string[]): Refusal => ({ allowed: false, code, reasons });

const stageLabel = (def: WorkflowEngineDef, id: StageId): string => def.workflow.stages.find((s) => s.id === id)?.label ?? id;

function roleNames(def: WorkflowEngineDef, t: Transition): string {
  const intake = intakeRoleLabel(def) === COORDINATOR_LABEL ? 'an intake coordinator' : 'a business analyst';
  return t.roles
    .map((r) => (r === 'submitter' ? 'the person who submitted the request' : r === 'ba' ? intake : r === 'admin' ? 'an administrator' : `a ${r.slice(7)} reviewer`))
    .join(' or ');
}

export function evaluateTransition(
  def: WorkflowEngineDef,
  sub: WorkflowSubmission,
  actor: AuthContext,
  transitionId: string,
  input: TransitionInput = {},
  doors?: DoorsInput,
  opts?: StateOptions,
): TransitionDecision {
  const t = def.workflow.transitions.find((x) => x.id === transitionId);
  if (!t) return refuse('WRONG_STAGE', `"${transitionId}" is not a step this request type has.`);
  if (!actorMayRun(actor, t, sub)) return refuse('WRONG_ROLE', `Only ${roleNames(def, t)} can do "${t.label}".`);
  if (!t.from.includes(sub.stage)) {
    return refuse(
      'WRONG_STAGE',
      `"${t.label}" is not available while the request is in "${stageLabel(def, sub.stage)}". It applies to: ${t.from.map((s) => stageLabel(def, s)).join(', ')}.`,
    );
  }
  let toStage: StageId;
  if (typeof t.to === 'string') toStage = t.to;
  else if (sub.previousStage !== undefined) {
    // A request moved to a version without that stage must not land in a stage nobody can open.
    if (!def.workflow.stages.some((s) => s.id === sub.previousStage)) return refuse('REQUIREMENT_UNMET', 'The stage this request goes back to is not part of its form any more. Ask an administrator to move it to another version.');
    toStage = sub.previousStage;
  } else return refuse('REQUIREMENT_UNMET', 'There is no earlier stage to go back to.');

  // Branches are judged after the effects. Routing is derived from the answers (routingOf), so the submission as it
  // stands gives the same routing that computeRouting will store.
  if (t.branches !== undefined && typeof t.to === 'string') {
    const hit = t.branches.find((b) => b.requires.every((r) => unmetReasons(def, sub, r, doors).length === 0));
    if (hit) toStage = hit.to;
  }

  const reasons = [...t.requires.flatMap((r) => unmetReasons(def, sub, r, doors)), ...(doors === undefined ? [] : gatingReasons(def, sub, doors, { transitionId: t.id }, opts))];
  if (reasons.length > 0) return refuse('REQUIREMENT_UNMET', ...reasons);
  if (t.reason === 'required' && (input.reason === undefined || input.reason.trim() === '')) {
    return refuse('REASON_REQUIRED', `Give a reason for "${t.label}".`);
  }
  return { allowed: true, transition: t, toStage };
}

export type ApplyTransitionResult = { ok: true; submission: WorkflowSubmission; event: HistoryEvent } | ({ ok: false } & Refusal);

/** What undo needs to put back, stored on the event. */
export interface TransitionUndoSnapshot {
  previousStage?: StageId | undefined;
  stageEnteredAt: string;
  routing?: WorkflowSubmission['routing'];
  hadRouting: boolean;
  /** The information request the step replaces, so undoing a second "request more information" puts the first back. */
  infoRequest?: WorkflowSubmission['infoRequest'];
  /**
   * The requester's reply to the information request the step replaces (their answers under the reply view, and the meta of each), which the step
   * removes from the request so the new round starts unanswered. Written with the step; Undo puts it back exactly. Absent on events from before this existed.
   */
  infoReply?: { answers: WorkflowSubmission['answers']; meta?: NonNullable<WorkflowSubmission['answerMeta']> };
}

/**
 * Evaluates, then returns the next aggregate and the history event, with the declared effects applied.
 * Version bumps and persistence belong to the caller (optimistic lock), not to this function.
 */
export function applyTransition(
  def: WorkflowEngineDef,
  sub: WorkflowSubmission,
  actor: AuthContext,
  transitionId: string,
  input: TransitionInput,
  ctx: ApplyContext,
  doors?: DoorsInput,
  opts?: StateOptions,
): ApplyTransitionResult {
  const d = evaluateTransition(def, sub, actor, transitionId, input, doors, opts);
  if (!d.allowed) return { ok: false, ...d };
  const { transition: t, toStage } = d;
  let next: WorkflowSubmission = {
    // What the requester saw was the end the request had then; a step leads away from it, or to a new one they have not seen.
    ...omit(sub, 'decisionSeenAt'),
    stage: toStage,
    previousStage: sub.stage,
    stageEnteredAt: ctx.now,
    updatedAt: ctx.now,
  };
  const snapshot: TransitionUndoSnapshot = {
    ...(sub.previousStage !== undefined ? { previousStage: sub.previousStage } : {}),
    stageEnteredAt: sub.stageEnteredAt,
    ...(sub.routing ? { routing: sub.routing } : {}),
    hadRouting: sub.routing !== undefined,
    ...(sub.infoRequest ? { infoRequest: sub.infoRequest } : {}),
  };
  for (const effect of t.effects ?? []) {
    // The checks the requester kept at Send stay with the routing record (staff dismiss them one by one): recomputing the results does not drop them.
    if (effect === 'computeRouting')
      next = { ...next, routing: { ...(sub.routing?.checkKept ? { checkKept: sub.routing.checkKept } : {}), results: routingOf(def, sub).results, computedAt: ctx.now } };
    else if (effect === 'openDomainReviews') next = { ...next, domainReviews: openReviews(def, sub, ctx.now, doors) };
    else if (effect === 'closeDomainReviews') next = { ...next, domainReviews: sub.domainReviews.map((r) => ({ ...r, closedAt: ctx.now })) };
    else if (effect === 'assignReference') {
      if (next.reference === undefined) {
        if (ctx.reference === undefined) throw new Error('applyTransition: "assignReference" needs ctx.reference.');
        next = { ...next, reference: ctx.reference };
      }
    }
  }
  const reason = input.reason?.trim();
  const event: HistoryEvent = {
    id: ctx.eventId,
    submissionId: sub.id,
    typeId: sub.typeId,
    at: ctx.now,
    actor: { oid: actor.oid, name: actor.name },
    action: t.id,
    fromStage: sub.stage,
    toStage,
    ...(reason ? { reason } : {}),
    visibility: 'all',
    detail: { transitionId: t.id, reasonVisibleToSubmitter: t.reasonVisibleToSubmitter, undoable: t.undoable, before: snapshot },
  };
  return { ok: true, submission: next, event };
}

/**
 * One review per routed domain. A current sign-off is kept; a stale one is flagged for re-review. A domain that is no
 * longer routed keeps its review, closed: storage never deletes a review row, so leaving it out would bring it back
 * open on the next load and keep its reviewer's access (same rule as `syncReviews` in the workspace use-cases).
 */
function openReviews(def: WorkflowEngineDef, sub: WorkflowSubmission, now: string, doors?: DoorsInput): DomainReviewState[] {
  const routed = routingOf(def, sub).routedDomains;
  const reopened = routed.map((domain): DomainReviewState => {
    const hash = signOffHash(def, sub, domain, doors);
    const old = sub.domainReviews.find((r) => r.domain === domain);
    if (!old) return { domain, status: 'awaiting', openedAt: now };
    const rest = omit(old, 'closedAt');
    if (old.status === 'signedOff') return { ...rest, status: old.answersHash === hash ? 'signedOff' : 'needsReReview' };
    return rest;
  });
  const dropped = sub.domainReviews.filter((r) => !routed.includes(r.domain)).map((r): DomainReviewState => (r.closedAt === undefined ? { ...r, closedAt: now } : r));
  return [...reopened, ...dropped];
}
