// BA routing changes (D-4, D-14): override a computed domain, decide a manual one, remove either, and confirm the
// result. Who may and when is `can('routingOverride')`; what routing says is the routing engine's.
import type { RoutingAddRequest, RoutingChangeResponse, RoutingClearRequest, RoutingDecideRequest, ConfirmRoutingRequest } from '@intake/shared/api/workspace';
import type { Definition, DomainId } from '@intake/shared/definitions/types';
import type { RoutingDecision } from '@intake/shared/engine/routing/index';
import { unmetReasons, type DomainReviewState, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { authorize as authorizeAny, loadSubmission, toAggregate, type LoadedSubmission } from '../submissions/access.ts';
import type { WorkspaceDeps } from './deps.ts';
import { buildRoutingPreview } from './preview.ts';
import { buildConfirmation, confirmationState, currentRouting } from './routingState.ts';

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
  const next: WorkflowSubmission = { ...ws, [key]: { ...(ws[key] ?? {}), [domain]: decision }, updatedAt: now };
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
  const next: WorkflowSubmission = { ...base, ...(Object.keys(rest).length > 0 ? { [key]: rest } : {}), updatedAt: now };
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
  let overrides = ws.overrides;
  let manualDecisions = ws.manualDecisions;
  for (const domain of domains) {
    if (def.routing.rules.find((r) => r.domain === domain)?.mode === 'manual') manualDecisions = { ...(manualDecisions ?? {}), [domain]: decision };
    else overrides = { ...(overrides ?? {}), [domain]: decision };
  }
  let next: WorkflowSubmission = { ...ws, ...(overrides ? { overrides } : {}), ...(manualDecisions ? { manualDecisions } : {}), updatedAt: now };
  const after = currentRouting(def, next);
  // Domains the routing engine now also routes because of the count (Project Management): said in the history, opened below.
  const alsoRouted = after.routedDomains.filter((d) => !before.routedDomains.includes(d) && !domains.includes(d));
  const reviewing = def.workflow.stages.find((s) => s.id === ws.stage)?.signOffOpen === true;
  if (reviewing) {
    const wasConfirmed = def.workflow.routingConfirmation !== 'none' && confirmationState(def, ws).state === 'confirmed';
    next = {
      ...next,
      routing: { ...(ws.routing?.checkKept ? { checkKept: ws.routing.checkKept } : {}), results: after.results, computedAt: now },
      domainReviews: reviewsAfterAdd(next, after.routedDomains, now),
      ...(wasConfirmed ? { extra: { ...next.extra, routingConfirmation: buildConfirmation(def, next, { oid: actor.oid, name: actor.name }, now) } } : {}),
    };
  }
  const events = domains.map((domain) =>
    eventFor(deps, ws, actor, now, def.routing.rules.find((r) => r.domain === domain)?.mode === 'manual' ? 'routingDecision' : 'routingOverride', domain, reason, {
      routed: true,
      added: true,
      ...(reviewing ? { opensReview: true } : {}),
      ...(alsoRouted.length > 0 ? { alsoRouted } : {}),
    }),
  );
  const committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, events);
  return { version: committed.version, routing: buildRoutingPreview(def, { ...next, version: committed.version }, actor) };
}
