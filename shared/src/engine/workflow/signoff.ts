// Sign-offs: staleness, the allRoutedSignedOff requirement, sign off and withdraw (D-27).
import type { DomainId } from '../../definitions/types.ts';
import type { AuthContext, HistoryEvent } from '../../ports/models.ts';
import { doorSignOffHash, gatingReasons } from '../doors/doors.ts';
import { signOffIsCurrent } from '../progress/domainStates.ts';
import type { DoorsInput, StateOptions } from '../doors/types.ts';
import { omit } from './omit.ts';
import { isRemovedReview } from './removed.ts';
import { actorHoldsRole } from './roles.ts';
import { currentAnswersHash, domainLabel, routingOf } from './state.ts';
import type { ApplyContext, DomainReviewState, Refusal, TransitionCode, WorkflowEngineDef, WorkflowSubmission } from './types.ts';

export type ReviewState = 'notOpened' | 'awaiting' | 'signedOff' | 'stale';

export interface ReviewStatus {
  domain: DomainId;
  state: ReviewState;
}

/**
 * The hash a domain's sign-off is made against. Without `doors` it is `currentAnswersHash`; with them it is the
 * door's own hash (ADR-D12), which equals `currentAnswersHash` while the door has no applicable requirement.
 */
export function signOffHash(def: WorkflowEngineDef, sub: WorkflowSubmission, domain: DomainId, doors?: DoorsInput): string {
  return doors === undefined ? currentAnswersHash(def, sub) : doorSignOffHash(def, sub, doors, domain);
}

/** Routed domains and where each review stands. A sign-off made against other answers is `stale`. */
export function reviewStatuses(def: WorkflowEngineDef, sub: WorkflowSubmission, doors?: DoorsInput): ReviewStatus[] {
  return routingOf(def, sub).routedDomains.map((domain) => {
    const hash = signOffHash(def, sub, domain, doors);
    const r = sub.domainReviews.find((x) => x.domain === domain);
    let state: ReviewState;
    if (!r) state = 'notOpened';
    else if (r.status === 'needsReReview') state = 'stale';
    else if (r.status === 'signedOff') state = signOffIsCurrent(r.answersHash, hash) ? 'signedOff' : 'stale';
    else state = 'awaiting';
    return { domain, state };
  });
}

export function allRoutedSignedOff(def: WorkflowEngineDef, sub: WorkflowSubmission, doors?: DoorsInput): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  for (const { domain, state } of reviewStatuses(def, sub, doors)) {
    const label = domainLabel(def, domain);
    if (state === 'notOpened') {
      // A routing choice nobody has confirmed is not published, so its domain has no review: the way out is the administrator's.
      const unconfirmed = sub.routing !== undefined && !sub.routing.results.some((r) => r.domain === domain && r.final === true);
      reasons.push(unconfirmed
        ? `${label} has not been asked to review this request yet, because its routing choice is not confirmed. An administrator has to clear or change it.`
        : `${label} has not been asked to review this request yet.`);
    }
    else if (state === 'awaiting') reasons.push(`${label} has not signed off yet.`);
    else if (state === 'stale') reasons.push(`${label}'s sign-off needs another look because the answers changed after it was given. ${label} needs to review again.`);
  }
  return { ok: reasons.length === 0, reasons };
}

const refuse = (code: TransitionCode, ...reasons: string[]): Refusal => ({ allowed: false, code, reasons });
const blank = (s: string | undefined): boolean => s === undefined || s.trim() === '';

export type SignOffDecision = { allowed: true } | Refusal;

function commonChecks(def: WorkflowEngineDef, sub: WorkflowSubmission, actor: AuthContext, domain: DomainId): Refusal | { review: DomainReviewState | undefined } {
  const label = domainLabel(def, domain);
  if (!actorHoldsRole(actor, `domain:${domain}`, sub)) return refuse('WRONG_ROLE', `Only a ${label} reviewer can do this.`);
  const stage = def.workflow.stages.find((s) => s.id === sub.stage);
  if (stage?.signOffOpen !== true) return refuse('WRONG_STAGE', `Sign-off is not open while the request is in "${stage?.label ?? sub.stage}".`);
  // An open review of a domain the request is no longer routed to is not a review to act on (older sends left some behind).
  return { review: sub.domainReviews.find((r) => r.domain === domain && r.closedAt === undefined && !isRemovedReview(sub, r)) };
}

export function evaluateSignOff(def: WorkflowEngineDef, sub: WorkflowSubmission, actor: AuthContext, domain: DomainId, doors?: DoorsInput, opts?: StateOptions): SignOffDecision {
  const c = commonChecks(def, sub, actor, domain);
  if ('allowed' in c) return c;
  const label = domainLabel(def, domain);
  if (!c.review) return refuse('REQUIREMENT_UNMET', `${label} has not been asked to review this request.`);
  if (c.review.status === 'signedOff' && c.review.answersHash === signOffHash(def, sub, domain, doors)) {
    return refuse('REQUIREMENT_UNMET', `${label} has already signed off and the answers have not changed since.`);
  }
  if (doors !== undefined) {
    const reasons = gatingReasons(def, sub, doors, { signOff: domain }, opts);
    if (reasons.length > 0) return refuse('REQUIREMENT_UNMET', ...reasons);
  }
  return { allowed: true };
}

export function evaluateWithdrawSignOff(def: WorkflowEngineDef, sub: WorkflowSubmission, actor: AuthContext, domain: DomainId, input: { reason?: string | undefined }): SignOffDecision {
  const c = commonChecks(def, sub, actor, domain);
  if ('allowed' in c) return c;
  const label = domainLabel(def, domain);
  if (!c.review || c.review.status !== 'signedOff') return refuse('REQUIREMENT_UNMET', `${label} has no sign-off to withdraw.`);
  if (c.review.signedOffByOid !== actor.oid) return refuse('WRONG_ROLE', 'You can only withdraw a sign-off you gave yourself.');
  if (blank(input.reason)) return refuse('REASON_REQUIRED', 'Say why you are withdrawing the sign-off.');
  return { allowed: true };
}

export type ApplyResult = { ok: true; submission: WorkflowSubmission; event: HistoryEvent } | ({ ok: false } & Refusal);

const fail = (d: Refusal): { ok: false } & Refusal => ({ ok: false, ...d });

export function applySignOff(def: WorkflowEngineDef, sub: WorkflowSubmission, actor: AuthContext, domain: DomainId, input: { comment?: string | undefined }, ctx: ApplyContext, doors?: DoorsInput, opts?: StateOptions): ApplyResult {
  const d = evaluateSignOff(def, sub, actor, domain, doors, opts);
  if (!d.allowed) return fail(d);
  const hash = signOffHash(def, sub, domain, doors);
  const reviews = sub.domainReviews.map((r): DomainReviewState => {
    if (r.domain !== domain) return r;
    const rest = omit(r, 'withdrawal');
    return {
      ...rest,
      status: 'signedOff',
      signedOffBy: actor.name,
      signedOffByOid: actor.oid,
      signedOffAt: ctx.now,
      answersHash: hash,
      ...(blank(input.comment) ? {} : { comment: input.comment as string }),
    };
  });
  return {
    ok: true,
    submission: { ...sub, domainReviews: reviews, updatedAt: ctx.now },
    event: {
      id: ctx.eventId,
      submissionId: sub.id,
      typeId: sub.typeId,
      at: ctx.now,
      actor: { oid: actor.oid, name: actor.name },
      action: 'signOff',
      domain,
      visibility: 'all',
      detail: { answersHash: hash },
    },
  };
}

export function applyWithdrawSignOff(def: WorkflowEngineDef, sub: WorkflowSubmission, actor: AuthContext, domain: DomainId, input: { reason?: string | undefined }, ctx: ApplyContext): ApplyResult {
  const d = evaluateWithdrawSignOff(def, sub, actor, domain, input);
  if (!d.allowed) return fail(d);
  const reason = (input.reason as string).trim();
  const reviews = sub.domainReviews.map((r): DomainReviewState => {
    if (r.domain !== domain) return r;
    const rest = omit(r, 'signedOffBy', 'signedOffByOid', 'signedOffAt', 'answersHash', 'comment');
    return { ...rest, status: 'awaiting', withdrawal: { reason, by: { oid: actor.oid, name: actor.name }, at: ctx.now } };
  });
  return {
    ok: true,
    submission: { ...sub, domainReviews: reviews, updatedAt: ctx.now },
    event: {
      id: ctx.eventId,
      submissionId: sub.id,
      typeId: sub.typeId,
      at: ctx.now,
      actor: { oid: actor.oid, name: actor.name },
      action: 'withdrawSignOff',
      domain,
      reason,
      visibility: 'all',
    },
  };
}
