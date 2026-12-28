// The review as a reviewer reads it: status, why the domain was asked, who else still has to sign, what they may do.
import type { AiAddedView, DomainReviewDetail, ReviewActionState, ReviewDisplayStatus, ReviewPeerView } from '@intake/shared/api/review';
import { gatingReasons, unmetRequirementIds, type DoorsInput } from '@intake/shared/engine/doors/index';
import type { Definition, DomainId } from '@intake/shared/definitions/types';
import { signOffIsCurrent } from '@intake/shared/engine/progress/index';
import { labelMapsOf, routedReasonLines, triggerKind, type TriggerKind } from '@intake/shared/engine/routing/index';
import { evaluateSignOff, signOffHash, evaluateWithdrawSignOff, type DomainReviewState, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { can, intakeRoleInText } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import type { DoorScope } from '../doors/scope.ts';
import { requirementView } from '../doors/view.ts';
import { flagView } from '../workspace/preview.ts';
import { currentRouting, shownCriterion } from '../workspace/routingState.ts';
import { isRemovedReview } from './removed.ts';

export const domainLabelOf = (def: Pick<Definition, 'domains'>, domain: DomainId): string => def.domains.find((d) => d.id === domain)?.label ?? domain;

/** `stale` when it was signed against other answers; the engine reaches the same verdict. */
export function displayStatus(def: Definition, ws: WorkflowSubmission, review: Pick<DomainReviewState, 'status' | 'answersHash' | 'domain'>, doors?: DoorsInput): ReviewDisplayStatus {
  if (review.status === 'signedOff' && !signOffIsCurrent(review.answersHash, signOffHash(def, ws, review.domain, doors))) return 'stale';
  return review.status;
}

/** Why the domain was routed, as the submitter reads it (D-48): the confirmed result, else what routing says now. */
export function routedReason(def: Definition, ws: WorkflowSubmission, domain: DomainId): string {
  const snap = ws.routing?.results.find((r) => r.domain === domain);
  if (snap) return snap.finalReason;
  return currentRouting(def, ws).results.find((r) => r.domain === domain)?.finalReason ?? '';
}

/**
 * The reason as one line per held reason, or nothing (ADR-E9). Only where the requester's answers route the request, and only when
 * the lines rebuilt from the stored rule trace, joined, are exactly the sentence above: a decision by hand or a label changed since give none.
 */
export function routedReasonList(def: Definition, ws: WorkflowSubmission, domain: DomainId): string[] | undefined {
  if (def.workflow?.routingConfirmation !== 'none') return undefined;
  const result = ws.routing?.results.find((r) => r.domain === domain) ?? currentRouting(def, ws).results.find((r) => r.domain === domain);
  if (!result) return undefined;
  const { labels, optionLabels } = labelMapsOf(def);
  return routedReasonLines(result, labels, optionLabels);
}

/**
 * The trigger label for the reason above: a hand change, else `triggerKind` of the computed result. Only for
 * types whose requester is not asked to confirm routing (the IT request): other types read exactly as before.
 */
export function routedKind(def: Definition, ws: WorkflowSubmission, domain: DomainId): TriggerKind | 'changedByHand' | 'addedByAi' | undefined {
  if (def.workflow?.routingConfirmation !== 'none') return undefined;
  const result = ws.routing?.results.find((r) => r.domain === domain) ?? currentRouting(def, ws).results.find((r) => r.domain === domain);
  if (!result) return undefined;
  if (result.override?.source === 'ai') return 'addedByAi';
  if (result.override) return 'changedByHand';
  return triggerKind(result);
}

/** The AI's three-part reason for a domain it added, for a reviewer of that domain; no criterion id, no job id. */
function aiAddedOf(def: Definition, ws: WorkflowSubmission, domain: DomainId): AiAddedView | undefined {
  const result = ws.routing?.results.find((r) => r.domain === domain) ?? currentRouting(def, ws).results.find((r) => r.domain === domain);
  const ai = result?.override?.source === 'ai' ? result.override.ai : undefined;
  return ai ? { evidence: ai.evidence.map((e) => ({ quote: e.quote, sourceQuestionId: e.sourceQuestionId, sourceLabel: e.sourceLabel })), inference: ai.inference, criterionShort: shownCriterion(def, ai), confidence: ai.confidence } : undefined;
}

const reasonsOf = (d: { allowed: true } | { allowed: false; reasons: string[] }): ReviewActionState => (d.allowed ? { allowed: true, reasons: [] } : { allowed: false, reasons: d.reasons });

/** Adds the ids of the blocking requirements when they are the whole reason sign-off is refused: the refusal is exactly the gating sentence. */
function withUnmet(def: Definition, ws: WorkflowSubmission, domain: DomainId, state: ReviewActionState, doors: DoorScope | undefined): DetailActions['signOff'] {
  if (state.allowed || doors === undefined) return state;
  const target = { signOff: domain };
  const gating = gatingReasons(def, ws, doors.input, target, doors.options);
  if (gating.length === 0 || state.reasons.length !== gating.length || state.reasons.some((r, i) => r !== gating[i])) return state;
  const ids = unmetRequirementIds(def, ws, doors.input, target, doors.options);
  return ids.length > 0 ? { ...state, unmetRequirementIds: ids } : state;
}

export function reviewActions(def: Definition, ws: WorkflowSubmission, actor: AuthContext, domain: DomainId, review: DomainReviewState, doors?: DoorScope): DetailActions {
  const open = review.closedAt === undefined;
  const stage = def.workflow.stages.find((s) => s.id === ws.stage);
  const owns = can('assignOwnDomainReview', actor, { def, submission: ws, domain });
  const base: ReviewActionState = open ? { allowed: true, reasons: [] } : { allowed: false, reasons: ['This review is closed.'] };
  const signOpen: ReviewActionState = stage?.signOffOpen === true ? base : { allowed: false, reasons: [`Reviews are not open while the request is in "${stage?.label ?? ws.stage}".`] };
  const flagged = ws.misrouteFlags.some((f) => f.domain === domain && f.status === 'open');
  const flagMisrouted: ReviewActionState = !owns.allowed
    ? { allowed: false, reasons: ['Only a reviewer of this domain can flag the request.'] }
    : !signOpen.allowed
      ? signOpen
      : flagged
        ? { allowed: false, reasons: [`You already flagged this request and ${intakeRoleInText(def)} has not answered yet.`] }
        : { allowed: true, reasons: [] };
  const signOff = reasonsOf(evaluateSignOff(def, ws, actor, domain, doors?.input, doors?.options));
  return {
    signOff: withUnmet(def, ws, domain, signOff, doors),
    withdrawSignOff: reasonsOf(evaluateWithdrawSignOff(def, ws, actor, domain, { reason: 'placeholder' })),
    flagMisrouted,
    assignToMe: !owns.allowed ? { allowed: false, reasons: ['Only a reviewer of this domain can take this review.'] } : signOpen,
  };
}
type DetailActions = DomainReviewDetail['actions'];

export function buildReviewDetail(def: Definition, ws: WorkflowSubmission, actor: AuthContext, domain: DomainId, review: DomainReviewState, doors?: DoorScope): DomainReviewDetail {
  const routed = currentRouting(def, ws).routedDomains;
  const addedByAi = new Set(routed.filter((d) => routedKind(def, ws, d) === 'addedByAi'));
  const peers = ws.domainReviews
    .filter((r) => routed.includes(r.domain) && !isRemovedReview(ws, r))
    .map((r): ReviewPeerView => {
      const status = displayStatus(def, ws, r, doors?.input);
      return {
        domain: r.domain,
        label: domainLabelOf(def, r.domain),
        status,
        ...(addedByAi.has(r.domain) ? { addedByAi: true as const } : {}),
        ...(r.status === 'signedOff' && r.signedOffBy ? { reviewer: r.signedOffBy } : {}),
        ...(r.status === 'signedOff' && r.signedOffAt ? { signedOffAt: r.signedOffAt } : {}),
        ...(r.status === 'signedOff' && r.comment ? { comment: r.comment } : {}),
      };
    });
  const stage = def.workflow.stages.find((s) => s.id === ws.stage);
  const kind = routedKind(def, ws, domain);
  const aiAdded = aiAddedOf(def, ws, domain);
  const routedReasons = routedReasonList(def, ws, domain);
  return {
    submissionId: ws.id,
    ...(ws.reference !== undefined ? { reference: ws.reference } : {}),
    title: ws.title,
    domain,
    domainLabel: domainLabelOf(def, domain),
    stage: { id: ws.stage, label: stage?.label ?? ws.stage },
    version: review.version ?? 0,
    requestVersion: ws.version,
    status: displayStatus(def, ws, review, doors?.input),
    closed: review.closedAt !== undefined,
    routedReason: routedReason(def, ws, domain),
    ...(routedReasons ? { routedReasons } : {}),
    ...(kind ? { routedKind: kind } : {}),
    ...(aiAdded ? { aiAdded } : {}),
    openedAt: review.openedAt,
    ...(review.status === 'signedOff' && review.signedOffBy && review.signedOffAt
      ? { signedOff: { by: review.signedOffBy, at: review.signedOffAt, ...(review.comment ? { comment: review.comment } : {}) } }
      : {}),
    ...(review.withdrawal ? { withdrawal: { reason: review.withdrawal.reason, by: review.withdrawal.by.name, at: review.withdrawal.at } } : {}),
    ...(review.assignee ? { assignee: { oid: review.assignee.oid, name: review.assignee.name } } : {}),
    assignedToMe: review.assignee?.oid === actor.oid,
    peers,
    flags: ws.misrouteFlags.filter((f) => f.domain === domain).map((f) => flagView(def, { ...f, version: 0 })),
    actions: reviewActions(def, ws, actor, domain, review, doors),
    ...(doors !== undefined ? { requirements: (def.doorRequirements ?? []).filter((r) => r.domain === domain && doors.statuses.some((s) => s.requirementId === r.id && s.state !== 'inactive')).map((r) => requirementView(doors, actor, r)) } : {}),
  };
}
