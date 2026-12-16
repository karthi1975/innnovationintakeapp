// `can(action, actor, context)`: the role and stage rules of the Authorization table, as one pure function.
// Wrong role => UNAUTHENTICATED (401) or FORBIDDEN (403). Right role but wrong stage or missing data =>
// a 409 code with reasons (WRONG_STAGE, REQUIREMENT_UNMET, REASON_REQUIRED), the same codes evaluateTransition uses.
import type { Definition, DomainId } from '../definitions/types.ts';
import { actorMayRun } from '../engine/workflow/roles.ts';
import type { AuthContext } from '../ports/models.ts';
import type { PolicyAction } from './matrix.ts';
import type { PolicyRequirement } from './doorContext.ts';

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
  /** The door requirement a door action is about (built with `policyRequirementOf`). */
  requirement?: PolicyRequirement;
}

export type PolicyRefusalCode = 'UNAUTHENTICATED' | 'FORBIDDEN' | 'WRONG_STAGE' | 'REQUIREMENT_UNMET' | 'REASON_REQUIRED';
export type PolicyDecision = { allowed: true } | { allowed: false; code: PolicyRefusalCode; reasons: string[] };

/** Where a stage is needed, the stage's definition must be in the context. */
const ROUTING_OVERRIDE_STAGE = 'assessment';
/** The domain request types have no assessment stage; the business analyst routes while the request is in triage. */
const DOMAIN_TYPE_ROUTING_STAGE = 'triage';
const routingStageOf = (def: PolicyContext['def']): string =>
  def !== undefined && !def.workflow.stages.some((s) => s.id === ROUTING_OVERRIDE_STAGE) ? DOMAIN_TYPE_ROUTING_STAGE : ROUTING_OVERRIDE_STAGE;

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
  const requirement = (): PolicyRequirement => {
    if (!ctx.requirement) throw new Error('policy: this action needs ctx.requirement');
    return ctx.requirement;
  };
  /** Does the actor hold one of the roles the requirement names as responsible? (`reviewer` needs an opened review.) */
  const responsible = (r: PolicyRequirement): boolean =>
    (r.responsible ?? []).some((role) => (role === 'submitter' ? owner : role === 'ba' ? staff : reviewer(r.domain)));
  /** "Responsible and Workable": a wrong role is a 403 (undefined); the right role on blocked work is a 409 with the reason. */
  const doorWork = (r: PolicyRequirement): Verdict | undefined => (responsible(r) ? (r.blocked ? stop(r.blocked.code, r.blocked.reason) : ok) : undefined);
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
    case 'dismissKeptCheck':
    case 'stageQueue':
    case 'aiStaffTask':
    case 'editFollowUp':
    case 'withdrawFollowUp':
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
      const routingStage = routingStageOf(ctx.def);
      const routingStageLabel = ctx.def?.workflow.stages.find((x) => x.id === routingStage)?.label ?? routingStage;
      return [sub?.stage === routingStage ? ok : stop('WRONG_STAGE', `Routing can only be changed at the stage "${routingStageLabel}".`)];
    }
    case 'routingAdd': {
      // Adding a domain: wherever routing may be changed, and in the stages the definition lists as add-only (D-77, ADR-R7).
      if (!staff) return [];
      if (blank(ctx.reason)) return [stop('REASON_REQUIRED', 'Give a reason for adding the domain.')];
      if (admin) return [ok];
      const addStages = ctx.def?.workflow.routingAddStages ?? [];
      if (sub !== undefined && addStages.includes(sub.stage)) return [ok];
      const routingStage = routingStageOf(ctx.def);
      const routingStageLabel = ctx.def?.workflow.stages.find((x) => x.id === routingStage)?.label ?? routingStage;
      return [sub?.stage === routingStage ? ok : stop('WRONG_STAGE', `Routing can only be changed at the stage "${routingStageLabel}".`)];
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
    case 'readDoors':
      return [owner ? ok : undefined, staff ? ok : undefined, anyReviewer ? ok : undefined];
    case 'saveDoorAnswers':
    case 'aiDoorDraft':
    case 'updateExternalForm':
    case 'issueDocument':
      return [doorWork(requirement())];
    case 'recordElsewhere': {
      const r = requirement();
      const v = doorWork(r);
      return [v === ok && r.allowRecordedElsewhere !== true ? stop('REQUIREMENT_UNMET', 'This requirement cannot be recorded as kept outside the app.') : v];
    }
    case 'uploadTaggedDocument': {
      const r = requirement();
      const base = rules('attachFile', actor, ctx);
      // The base rule lets any reviewer attach during review; a tagged upload is for the requirement's own door only.
      const own = ctx.requirement && reviewer(r.domain);
      return [base[0], base[1], own ? base[2] : undefined, doorWork(r)];
    }
    case 'retagAttachment': {
      if (!ctx.attachment) throw new Error('policy: this action needs ctx.attachment');
      const own = ctx.attachment.uploadedByOid === actor.oid;
      return [staff ? ok : undefined, own && owner ? ok : undefined, own && reviewer(ctx.domain) ? ok : undefined];
    }
    case 'waiveRequirement': {
      if (!staff) return [];
      if (blank(ctx.reason)) return [stop('REASON_REQUIRED', 'Say why this requirement is being waived or restored.')];
      if (ctx.requirement && ctx.requirement.applicable === false) return [stop('REQUIREMENT_UNMET', 'This requirement is not needed for this request, so there is nothing to waive.')];
      return [ok];
    }
    case 'readDoorSnapshots':
      return [owner && requirement().submitterSees === 'statusAndContent' ? ok : undefined, staff ? ok : undefined, anyReviewer ? ok : undefined];
    case 'editDoorDefinition':
      return [admin ? ok : undefined];
    case 'readSponsors':
      return [ok];
    case 'manageSponsors':
      return [admin ? ok : undefined];
    case 'similarRequests':
      return [staff ? ok : undefined];
    case 'similarForDomain':
    case 'dismissSimilar':
      return [staff ? ok : undefined, reviewer(ctx.domain) ? ok : undefined];
    case 'rebuildIndex':
      return [admin ? ok : undefined];
    case 'aiRoutingAdds':
      // No person holds this action (ADR-RA3, ADR-RA9): the system job passes its own gate, never `can()`.
      return [];
    case 'moveDefinitionVersion':
      return [admin ? (blank(ctx.reason) ? stop('REASON_REQUIRED', 'Say why you are moving this request to another version.') : ok) : undefined];
  }
}

/**
 * Whether a past request (a candidate) may be shown to the actor in a similar-requests list. The existing read rule is
 * re-checked per candidate, so nobody sees content of a request they could not open directly. In the domain view
 * (`domain` given) the candidate must also have an opened, non-removed review by that domain (ARCH-ai-assistance question 2a).
 */
export function canShowSimilarCandidate(actor: AuthContext | undefined, candidate: PolicySubmission, scope: { domain?: DomainId } = {}): boolean {
  if (!can('readSubmission', actor, { submission: candidate }).allowed) return false;
  if (scope.domain === undefined) return true;
  return candidate.domainReviews.some((r) => r.domain === scope.domain && !isRemovedReview(candidate, r));
}
