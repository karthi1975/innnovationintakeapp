// BA routing changes (D-4, D-14): override a computed domain, decide a manual one, remove either, and confirm the
// result. Who may and when is `can('routingOverride')`; what routing says is the routing engine's.
import type { RoutingChangeResponse, RoutingClearRequest, RoutingDecideRequest, ConfirmRoutingRequest } from '@intake/shared/api/workspace';
import type { Definition, DomainId } from '@intake/shared/definitions/types';
import type { RoutingDecision } from '@intake/shared/engine/routing/index';
import { unmetReasons, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { authorize, loadSubmission, toAggregate, type LoadedSubmission } from '../submissions/access.ts';
import type { WorkspaceDeps } from './deps.ts';
import { buildRoutingPreview } from './preview.ts';
import { buildConfirmation, currentRouting } from './routingState.ts';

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
    throw new DomainError('REQUIREMENT_UNMET', why, { blockedBy: [why] });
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
