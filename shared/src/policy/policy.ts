// `can(action, actor, context)`: the role and stage rules of the Authorization table, as one pure function.
// Wrong role => UNAUTHENTICATED (401) or FORBIDDEN (403). Right role but wrong stage or missing data =>
// a 409 code with reasons (WRONG_STAGE, REQUIREMENT_UNMET, REASON_REQUIRED), the same codes evaluateTransition uses.
import type { Definition, DomainId } from '../definitions/types.ts';
import { actorMayRun } from '../engine/workflow/roles.ts';
import type { AuthContext } from '../ports/models.ts';
import type { PolicyAction } from './matrix.ts';

export type SuggestionKind = 'prefill' | 'routingFacts' | 'committeeSummary' | 'followUps' | 'domainScore';

export interface PolicySubmission {
  stage: string;
  stageEnteredAt: string;
  submitter: { oid: string };
  /** Opened domain reviews; a reviewer sees a request only for a domain listed here (and not removed, see `isRemovedReview`). */
  domainReviews: readonly { domain: DomainId; closedAt?: string | undefined }[];
  /** The stored routing the submitter sees; with `closedAt` it tells a removed domain from one closed by the decision. */
  routing?: { results: readonly { domain: DomainId; final: boolean | null }[] } | undefined;
}

/**
 * A review closed because its domain left the routing (a resolved misroute flag) is removed: its reviewer no longer
 * reads or acts on the request. A review closed by the decision is not (the domain stays routed).
 */
export function isRemovedReview(sub: Pick<PolicySubmission, 'routing'>, review: { domain: DomainId; closedAt?: string | undefined }): boolean {
  if (review.closedAt === undefined) return false;
  return !(sub.routing?.results ?? []).some((r) => r.domain === review.domain && r.final === true);
}

export interface PolicyContext {
  def?: Pick<Definition, 'workflow'>;
  submission?: PolicySubmission;
  /** The domain the action is about (domain queue, sign-off, scores, flags). */
  domain?: DomainId;
  viewId?: string;
  transitionId?: string;
  /** The reason supplied with the request, if any. */
  reason?: string | undefined;
  queue?: 'mine' | 'domain' | 'stage';
  suggestion?: SuggestionKind;
  attachment?: { uploadedByOid: string; uploadedAt: string };
}

export type PolicyRefusalCode = 'UNAUTHENTICATED' | 'FORBIDDEN' | 'WRONG_STAGE' | 'REQUIREMENT_UNMET' | 'REASON_REQUIRED';
export type PolicyDecision = { allowed: true } | { allowed: false; code: PolicyRefusalCode; reasons: string[] };

/** Where a stage is needed, the stage's definition must be in the context. */
const ROUTING_OVERRIDE_STAGE = 'assessment';

type Verdict = 'ok' | { code: Exclude<PolicyRefusalCode, 'UNAUTHENTICATED' | 'FORBIDDEN'>; reason: string };
const ok: Verdict = 'ok';
const stop = (code: Exclude<PolicyRefusalCode, 'UNAUTHENTICATED' | 'FORBIDDEN'>, reason: string): Verdict => ({ code, reason });
const blank = (s: string | undefined): boolean => s === undefined || s.trim() === '';

export function can(action: PolicyAction, actor: AuthContext | undefined, ctx: PolicyContext = {}): PolicyDecision {
  if (!actor) return { allowed: false, code: 'UNAUTHENTICATED', reasons: ['Sign in to continue.'] };
  const verdicts = rules(action, actor, ctx).filter((v): v is Verdict => v !== undefined);
  if (verdicts.includes(ok)) return { allowed: true };
  const first = verdicts.find((v) => v !== ok);
  if (typeof first === 'object') return { allowed: false, code: first.code, reasons: [first.reason] };
  return { allowed: false, code: 'FORBIDDEN', reasons: ["You don't have access to do this."] };
}

function rules(action: PolicyAction, actor: AuthContext, ctx: PolicyContext): (Verdict | undefined)[] {
  const has = (r: string): boolean => actor.roles.includes(r);
  const staff = has('ba') || has('admin');
  const admin = has('admin');
  const sub = ctx.submission;
  const owner = sub !== undefined && sub.submitter.oid === actor.oid;
  const domainRole = (d: DomainId | undefined): boolean => d !== undefined && has(`domain:${d}`);
  /** A reviewer of a domain that has an opened review on this request. */
  const reviewer = (d: DomainId | undefined): boolean => sub !== undefined && domainRole(d) && sub.domainReviews.some((r) => r.domain === d && !isRemovedReview(sub, r));
  /** A reviewer of any domain still part of this request (for reading). */
  const anyReviewer = sub !== undefined && sub.domainReviews.some((r) => has(`domain:${r.domain}`) && !isRemovedReview(sub, r));
  const stage = (): { id: string; label: string; kind: string; owner: string; signOffOpen: boolean; editable: { viewId: string; roles: string[] }[] } | undefined => {
    if (!sub) throw new Error('policy: this action needs ctx.submission');
    if (!ctx.def) throw new Error('policy: this action needs ctx.def');
    const s = ctx.def.workflow.stages.find((x) => x.id === sub.stage);
    return s ? { id: s.id, label: s.label, kind: s.kind, owner: s.owner, signOffOpen: s.signOffOpen === true, editable: s.editable } : undefined;
  };
  const stageName = (): string => stage()?.label ?? sub?.stage ?? 'this stage';

  switch (action) {
    case 'me':
    case 'createDraft':
    case 'listMine':
      return [ok];
    case 'readSubmission':
    case 'downloadAttachment':
    case 'exportRequest':
      return [owner ? ok : undefined, staff ? ok : undefined, anyReviewer ? ok : undefined];
    case 'saveAnswers': {
      const s = stage();
      const can_ = (r: string): boolean => (s?.editable ?? []).some((e) => e.roles.includes(r) && (ctx.viewId === undefined || e.viewId === ctx.viewId));
      const wrong = stop('WRONG_STAGE', `Answers can't be changed while the request is in "${stageName()}".`);
      return [
        owner ? (can_('submitter') ? ok : wrong) : undefined,
        staff ? ((has('ba') && can_('ba')) || (admin && can_('admin')) ? ok : admin ? (blank(ctx.reason) ? stop('REASON_REQUIRED', 'Say why you are correcting this answer.') : ok) : wrong) : undefined,
      ];
    }
    case 'confirmCarried':
    case 'assignRequest':
    case 'resolveFlag':
    case 'stageQueue':
    case 'aiStaffTask':
    case 'editFollowUp':
    case 'undo':
      return [staff ? ok : undefined];
    case 'transition': {
      const ts = ctx.def?.workflow.transitions ?? [];
      if (!sub) throw new Error('policy: this action needs ctx.submission');
      const mine = ctx.transitionId === undefined ? ts : ts.filter((t) => t.id === ctx.transitionId);
      return [mine.some((t) => actorMayRun(actor, t, sub)) ? ok : undefined];
    }
    case 'assignOwnDomainReview':
    case 'flagMisrouted':
      return [reviewer(ctx.domain) ? ok : undefined];
    case 'routingOverride': {
      if (!staff) return [];
      if (blank(ctx.reason)) return [stop('REASON_REQUIRED', 'Give a reason for the routing change.')];
      if (admin) return [ok];
      return [sub?.stage === ROUTING_OVERRIDE_STAGE ? ok : stop('WRONG_STAGE', `Routing can only be changed while the request is in "${ROUTING_OVERRIDE_STAGE}".`)];
    }
    case 'domainQueue':
      return [staff || domainRole(ctx.domain) ? ok : undefined];
    case 'signOff':
      return [reviewer(ctx.domain) ? (stage()?.signOffOpen ? ok : stop('WRONG_STAGE', `Sign-off is not open while the request is in "${stageName()}".`)) : undefined];
    case 'attachFile': {
      const s = stage();
      return [
        owner ? (s?.owner === 'submitter' ? ok : stop('WRONG_STAGE', `You can attach files only while the request is with you, not in "${stageName()}".`)) : undefined,
        staff ? (s !== undefined && s.kind !== 'terminal' ? ok : stop('WRONG_STAGE', `Files can't be added once a request is closed.`)) : undefined,
        anyReviewer ? (s?.signOffOpen ? ok : stop('WRONG_STAGE', `Reviewers can attach files only during review, not in "${stageName()}".`)) : undefined,
      ];
    }
    case 'removeAttachment': {
      if (!ctx.attachment || !sub) throw new Error('policy: this action needs ctx.attachment and ctx.submission');
      const own = ctx.attachment.uploadedByOid === actor.oid;
      const sameStage = ctx.attachment.uploadedAt >= sub.stageEnteredAt;
      const ownVerdict = (): Verdict | undefined =>
        own ? (sameStage ? ok : stop('REQUIREMENT_UNMET', 'You can remove your own file only until the request moves to the next stage.')) : undefined;
      return [
        staff ? (blank(ctx.reason) ? stop('REASON_REQUIRED', 'Say why you are removing this file.') : ok) : undefined,
        owner ? ownVerdict() : undefined,
        anyReviewer ? ownVerdict() : undefined,
      ];
    }
    case 'exportQueue':
      if (ctx.queue === 'mine') return [ok];
      if (ctx.queue === 'domain') return [staff || domainRole(ctx.domain) ? ok : undefined];
      return [staff ? ok : undefined];
    case 'aiPrefill':
      return [owner ? (stage()?.owner === 'submitter' ? ok : stop('WRONG_STAGE', `AI prefill is available only while the request is with you, not in "${stageName()}".`)) : undefined];
    case 'aiDomainScore':
      return [staff || reviewer(ctx.domain) ? ok : undefined];
    case 'decideSuggestion':
      switch (ctx.suggestion) {
        case 'prefill':
          return [owner ? ok : undefined];
        case 'routingFacts':
        case 'committeeSummary':
        case 'followUps':
          return [staff ? ok : undefined];
        case 'domainScore':
          return [reviewer(ctx.domain) ? ok : undefined];
        default:
          throw new Error('policy: decideSuggestion needs ctx.suggestion');
      }
    case 'dashboard':
      return [staff || actor.roles.some((r) => r.startsWith('domain:')) ? ok : undefined];
    case 'editDefinition':
      return [admin ? ok : undefined];
    case 'moveDefinitionVersion':
      return [admin ? (blank(ctx.reason) ? stop('REASON_REQUIRED', 'Say why you are moving this request to another version.') : ok) : undefined];
  }
}
