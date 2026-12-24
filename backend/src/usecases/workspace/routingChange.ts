// BA routing changes (D-4, D-14): override a computed domain, decide a manual one, remove either, and confirm the
// result. Who may and when is `can('routingOverride')`; what routing says is the routing engine's.
import type { RoutingAddRequest, RoutingChangeResponse, RoutingClearRequest, RoutingDecideRequest, ConfirmRoutingRequest } from '@intake/shared/api/workspace';
import type { Definition, DomainId } from '@intake/shared/definitions/types';
import type { RoutingDecision } from '@intake/shared/engine/routing/index';
import type { RoutingResult } from '@intake/shared/engine/routing/index';
import { unmetReasons, type DomainReviewState, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { authorize as authorizeAny, loadSubmission, toAggregate, type LoadedSubmission } from '../submissions/access.ts';
import type { WorkspaceDeps } from './deps.ts';
import { buildRoutingPreview } from './preview.ts';
import { buildConfirmation, confirmationState, currentRouting, publishAfterConfirmedChange, type RoutingConfirmation } from './routingState.ts';

/** As `authorize`, but a refusal with one reason says it once (the message), not again as `blockedBy`. */
const authorize: typeof authorizeAny = (action, actor, ctx) => {
  try {
    authorizeAny(action, actor, ctx);
  } catch (error) {
    if (error instanceof DomainError && error.extras.blockedBy?.length === 1 && error.extras.blockedBy[0] === error.message) throw new DomainError(error.code, error.message);
    throw error;
  }
};

const stale = (ws: WorkflowSubmission): DomainError => new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { currentVersion: ws.version, entity: 'submission' });

/** The domains AI must never add on this request: a person took them off (ARCH ai-routing-adds 5.2, ADR-RA10). Staff-only; it only grows. */
export const AI_BLOCKED_KEY = 'aiRoutingBlocked';
export function aiBlockedOf(ws: Pick<WorkflowSubmission, 'extra'>): DomainId[] {
  const list = ws.extra[AI_BLOCKED_KEY];
  return Array.isArray(list) ? list.filter((d): d is DomainId => typeof d === 'string') : [];
}
/** `ws` with the domain on the blocked list, written in the same commit as the person's act that takes it off. */
export function withAiBlocked<T extends Pick<WorkflowSubmission, 'extra'>>(ws: T, domain: DomainId): T {
  const blocked = aiBlockedOf(ws);
  return blocked.includes(domain) ? ws : { ...ws, extra: { ...ws.extra, [AI_BLOCKED_KEY]: [...blocked, domain] } };
}

/** Overrides replace a computed domain's result; decisions are for the manual ones (Innovation today). */
function ruleFor(def: Definition, domain: DomainId, kind: 'override' | 'manual'): void {
  const rule = def.routing.rules.find((r) => r.domain === domain);
  if (!rule) throw notFound('That domain does not exist in this request type.');
  if (kind === 'override' && rule.mode !== 'computed') {
    throw invalid('Use a decision for this domain.', { kind: [`${domain} is decided by hand, not by a rule. Record a decision instead of an override.`] });
  }
  if (kind === 'manual' && rule.mode !== 'manual') {
    throw invalid('Use an override for this domain.', { kind: [`${domain} is decided by a rule. Override its result instead of recording a decision.`] });
  }
}

const eventFor = (deps: WorkspaceDeps, ws: WorkflowSubmission, actor: AuthContext, now: string, action: string, domain: DomainId, reason: string, detail: Record<string, unknown>): HistoryEvent => ({
  id: deps.ids.ulid(),
  submissionId: ws.id,
  typeId: ws.typeId,
  at: now,
  actor: { oid: actor.oid, name: actor.name },
  action,
  domain,
  reason,
  // Drafts of a decision stay with staff; the submitter sees routing only once the BA confirms it (D-24).
  visibility: 'staff',
  detail,
});

async function write(deps: WorkspaceDeps, actor: AuthContext, loaded: LoadedSubmission, next: WorkflowSubmission, event: HistoryEvent): Promise<RoutingChangeResponse> {
  const committed = await deps.submissionWriter.commit(toAggregate(next), loaded.ws.version, [event]);
  return { version: committed.version, routing: buildRoutingPreview(loaded.def, { ...next, version: committed.version }, actor) };
}

/**
 * In a stage with sign-off open, the reviews follow the routing that was just confirmed: a domain routed again has its review reopened and a
 * domain no longer routed has its review closed. Nothing is published by an override alone (D-24): the requester reads routing as last
 * confirmed, so only the confirmation, and a flag's "remove" for its own domain, refresh the saved list.
 */
function syncReviews(def: Definition, ws: WorkflowSubmission, routedDomains: readonly DomainId[], now: string): DomainReviewState[] {
  if (def.workflow.stages.find((s) => s.id === ws.stage)?.signOffOpen !== true) return ws.domainReviews;
  return reviewsAfterAdd(ws, routedDomains, now).map((r) => (routedDomains.includes(r.domain) || r.closedAt !== undefined ? r : { ...r, closedAt: now }));
}

export async function decideRouting(deps: WorkspaceDeps, actor: AuthContext, id: string, domain: DomainId, input: RoutingDecideRequest): Promise<RoutingChangeResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;
  authorize('routingOverride', actor, { def, submission: ws, reason: input.reason });
  ruleFor(def, domain, input.kind);
  if (ws.version !== input.expectedVersion) throw stale(ws);
  const now = deps.clock.now();
  const reason = input.reason.trim();
  const decision: RoutingDecision = { routed: input.routed, reason, by: actor.name, at: now };
  const key = input.kind === 'override' ? 'overrides' : 'manualDecisions';
  const decided: WorkflowSubmission = { ...ws, [key]: { ...(ws[key] ?? {}), [domain]: decision }, updatedAt: now };
  // A domain a person takes off is never re-added by AI (ADR-RA10): the block is written in this same commit.
  const next = input.routed ? decided : withAiBlocked(decided, domain);
  const action = input.kind === 'override' ? 'routingOverride' : 'routingDecision';
  return write(deps, actor, loaded, next, eventFor(deps, ws, actor, now, action, domain, reason, { routed: input.routed }));
}

export async function clearRouting(deps: WorkspaceDeps, actor: AuthContext, id: string, domain: DomainId, input: RoutingClearRequest): Promise<RoutingChangeResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;
  authorize('routingOverride', actor, { def, submission: ws, reason: input.reason });
  ruleFor(def, domain, input.kind);
  if (ws.version !== input.expectedVersion) throw stale(ws);
  const key = input.kind === 'override' ? 'overrides' : 'manualDecisions';
  const existing = ws[key];
  if (!existing || !Object.hasOwn(existing, domain)) {
    const why = input.kind === 'override' ? 'There is no override to remove for this domain.' : 'There is no decision to remove for this domain.';
    throw new DomainError('REQUIREMENT_UNMET', why);
  }
  const { [domain]: removed, ...rest } = existing;
  const now = deps.clock.now();
  const { [key]: _old, ...base } = ws;
  void _old;
  const cleared: WorkflowSubmission = { ...base, ...(Object.keys(rest).length > 0 ? { [key]: rest } : {}), updatedAt: now };
  // Clearing an override the AI wrote takes the domain off for good: AI does not add it again (ADR-RA10).
  const next = removed?.source === 'ai' ? withAiBlocked(cleared, domain) : cleared;
  const action = input.kind === 'override' ? 'routingOverrideRemoved' : 'routingDecisionRemoved';
  return write(deps, actor, loaded, next, eventFor(deps, ws, actor, now, action, domain, input.reason.trim(), { routed: removed?.routed ?? null }));
}

export async function confirmRouting(deps: WorkspaceDeps, actor: AuthContext, id: string, input: ConfirmRoutingRequest): Promise<RoutingChangeResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;
  // Only the role and the stage matter here (a BA confirms in assessment, an admin any time); the reason is a stand-in.
  authorize('routingOverride', actor, { def, submission: ws, reason: 'Routing confirmed' });
  if (ws.version !== input.expectedVersion) throw stale(ws);
  const routing = currentRouting(def, ws);
  if (!routing.routingDetermined) {
    const reasons = unmetReasons(def, ws, { routingDetermined: true });
    throw new DomainError('REQUIREMENT_UNMET', reasons[0] ?? 'Routing is not settled yet.', { blockedBy: reasons });
  }
  const now = deps.clock.now();
  const next: WorkflowSubmission = {
    ...ws,
    // The routing the submitter and reviewers see is the confirmed one.
    routing: { ...(ws.routing?.checkKept ? { checkKept: ws.routing.checkKept } : {}), results: routing.results, computedAt: now },
    domainReviews: syncReviews(def, ws, routing.routedDomains, now),
    extra: { ...ws.extra, routingConfirmation: buildConfirmation(def, ws, { oid: actor.oid, name: actor.name }, now) },
    updatedAt: now,
  };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'routingConfirmed',
    visibility: 'staff',
    detail: { routedDomains: routing.routedDomains },
  };
  return write(deps, actor, loaded, next, event);
}

/** The reviews a routing change leaves open: one per routed domain. A review that was closed is reopened; the others are untouched. */
function reviewsAfterAdd(ws: WorkflowSubmission, routedDomains: readonly DomainId[], now: string): DomainReviewState[] {
  const reviews = [...ws.domainReviews];
  for (const domain of routedDomains) {
    const at = reviews.findIndex((r) => r.domain === domain);
    const old = reviews[at];
    if (old === undefined) {
      reviews.push({ domain, status: 'awaiting', openedAt: now });
    } else if (old.closedAt !== undefined) {
      const { closedAt: _closed, ...rest } = old;
      void _closed;
      // A sign-off given before the domain left is not current any more: it asks for another look.
      reviews[at] = old.status === 'signedOff' ? { ...rest, status: 'needsReReview' } : rest;
    }
  }
  return reviews;
}

/** One domain to add: its decision, and the history entry written for it (built once the writer knows what else the add routed). */
export interface DomainAdd {
  domain: DomainId;
  decision: RoutingDecision;
  event: (ctx: { opensReview: boolean; alsoRouted: DomainId[] }) => HistoryEvent;
}

/** What the writer knows after the adds, for a caller that finishes the same commit (kept checks) or reports. */
export interface AddContext {
  before: RoutingResult;
  after: RoutingResult;
  opensReview: boolean;
  alsoRouted: DomainId[];
}

export interface AppliedAdds extends AddContext {
  version: number;
  next: WorkflowSubmission;
}

/**
 * The one add writer (ADR-RA2), shared by the coordinator's `addDomains` and the AI's `applyAiRoutingAdds`. It never authorizes: the
 * caller has. One commit: the overrides (or manual decisions), and where the stage has `signOffOpen` the added domains' reviews, the
 * refreshed routing the requester reads, and Project Management recounted by the routing engine (pass 2). Other domains' reviews and
 * sign-offs are untouched. `confirmedBy` is who a still-confirmed routing stays confirmed by. `finish` may change the request and add
 * history entries in the same commit; a stale `expectedVersion` makes the commit throw `ConflictError`.
 */
export async function applyDomainAdds(
  deps: WorkspaceDeps,
  loaded: LoadedSubmission,
  now: string,
  adds: readonly DomainAdd[],
  confirmedBy: Pick<RoutingConfirmation, 'by' | 'at'>,
  finish?: (next: WorkflowSubmission, ctx: AddContext) => { ws: WorkflowSubmission; events: HistoryEvent[] },
): Promise<AppliedAdds> {
  const { ws, def } = loaded;
  const domains = adds.map((a) => a.domain);
  const before = currentRouting(def, ws);
  let overrides = ws.overrides;
  let manualDecisions = ws.manualDecisions;
  for (const { domain, decision } of adds) {
    if (def.routing.rules.find((r) => r.domain === domain)?.mode === 'manual') manualDecisions = { ...(manualDecisions ?? {}), [domain]: decision };
    else overrides = { ...(overrides ?? {}), [domain]: decision };
  }
  let next: WorkflowSubmission = { ...ws, ...(overrides ? { overrides } : {}), ...(manualDecisions ? { manualDecisions } : {}), updatedAt: now };
  const after = currentRouting(def, next);
  // Domains the routing engine now also routes because of the count (Project Management): said in the history, opened below.
  const alsoRouted = after.routedDomains.filter((d) => !before.routedDomains.includes(d) && !domains.includes(d));
  const opensReview = def.workflow.stages.find((s) => s.id === ws.stage)?.signOffOpen === true;
  if (opensReview) {
    const wasConfirmed = def.workflow.routingConfirmation !== 'none' && confirmationState(def, ws).state === 'confirmed';
    // Access is judged from the stored routing, so reviews open exactly for the domains this write publishes as routed. An override of another
    // domain that nobody confirmed is not published here (D-24), so it gets no review yet: its reviewer would be refused until it is.
    const results = wasConfirmed ? after.results : publishAfterConfirmedChange(def, next, domains);
    const publishedRouted = results.filter((r) => r.final === true).map((r) => r.domain);
    next = {
      ...next,
      // A confirmed routing publishes its whole result; otherwise only the added domains and the count's consequence (Project Management).
      routing: { ...(ws.routing?.checkKept ? { checkKept: ws.routing.checkKept } : {}), results, computedAt: now },
      domainReviews: reviewsAfterAdd(next, publishedRouted, now),
      ...(wasConfirmed ? { extra: { ...next.extra, routingConfirmation: buildConfirmation(def, next, confirmedBy.by, confirmedBy.at) } } : {}),
    };
  }
  const ctx: AddContext = { before, after, opensReview, alsoRouted };
  const events = adds.map((a) => a.event({ opensReview, alsoRouted }));
  const finished = finish ? finish(next, ctx) : { ws: next, events: [] };
  const committed = await deps.submissionWriter.commit(toAggregate(finished.ws), ws.version, [...events, ...finished.events]);
  return { ...ctx, version: committed.version, next: finished.ws };
}

/**
 * POST /api/submissions/{id}/routing/add (D-77). Adds one or several domains with one reason, in one write: each gets its own
 * history entry with that reason. Where the request's stage is one of the definition's `routingAddStages` (the IT domains are
 * reviewing) the added domains' reviews are opened in the same write, the routing the requester sees is refreshed, and Project
 * Management is recounted by the routing engine itself (pass 2). Other domains' reviews and sign-offs are not touched. Nothing
 * is removed here, and a domain that is already routed refuses the whole request.
 */
export async function addDomains(deps: WorkspaceDeps, actor: AuthContext, id: string, input: RoutingAddRequest): Promise<RoutingChangeResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def } = loaded;
  authorize('routingAdd', actor, { def, submission: ws, reason: input.reason });
  const domains = [...new Set(input.domains)];
  if (domains.length === 0) throw invalid('No IT domain was added.', { domains: ['Choose at least one IT domain to add.'] });
  const before = currentRouting(def, ws);
  for (const domain of domains) {
    const rule = def.routing.rules.find((r) => r.domain === domain);
    if (!rule) throw notFound('That domain does not exist in this request type.');
    const row = before.results.find((r) => r.domain === domain);
    if (row?.final === true) {
      const label = def.domains.find((d) => d.id === domain)?.label ?? domain;
      throw invalid('No IT domain was added.', { domains: [`${label} is already routed. Choose only domains that are not routed.`] });
    }
  }
  if (ws.version !== input.expectedVersion) throw stale(ws);
  const now = deps.clock.now();
  const reason = input.reason.trim();
  const decision: RoutingDecision = { routed: true, reason, by: actor.name, at: now };
  const adds: DomainAdd[] = domains.map((domain) => ({
    domain,
    decision,
    event: ({ opensReview, alsoRouted }) =>
      eventFor(deps, ws, actor, now, def.routing.rules.find((r) => r.domain === domain)?.mode === 'manual' ? 'routingDecision' : 'routingOverride', domain, reason, {
        routed: true,
        added: true,
        ...(opensReview ? { opensReview: true } : {}),
        ...(alsoRouted.length > 0 ? { alsoRouted } : {}),
      }),
  }));
  const applied = await applyDomainAdds(deps, loaded, now, adds, { by: { oid: actor.oid, name: actor.name }, at: now });
  return { version: applied.version, routing: buildRoutingPreview(def, { ...applied.next, version: applied.version }, actor) };
}
