// Misroute flags (D-46): a reviewer raises one, the BA resolves it. Raising is the reviewer slice's route later; the
// use-case lives here so the BA's resolution and the tests have one place for the rules about flags.
import type { MisrouteFlagView, ResolveFlagRequest, ResolveFlagResponse } from '@intake/shared/api/workspace';
import type { DomainId } from '@intake/shared/definitions/types';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { MisrouteFlagRecord } from '@intake/shared/ports/flags';
import { intakeRoleInText } from '@intake/shared/policy/index';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { authorize, loadSubmission, toAggregate } from '../submissions/access.ts';
import type { WorkspaceDeps } from './deps.ts';
import { buildRoutingPreview, flagView } from './preview.ts';
import { withAiBlocked } from './routingChange.ts';
import { buildConfirmation, confirmationState, currentRouting, publishAfterConfirmedChange } from './routingState.ts';

/** A reviewer of a routed domain tells the BA the request does not belong with them. Hidden from the submitter until resolved. */
export async function raiseMisrouteFlag(deps: WorkspaceDeps, actor: AuthContext, id: string, domain: DomainId, input: { reason: string }): Promise<MisrouteFlagView> {
  const { ws, def } = await loadSubmission(deps, id);
  authorize('flagMisrouted', actor, { submission: ws, domain });
  const reason = input.reason.trim();
  if (reason === '') throw invalid('Say why this request does not belong with this domain.', { reason: [`Give a reason so ${intakeRoleInText(def)} can decide.`] });
  const now = deps.clock.now();
  const flag: MisrouteFlagRecord = { id: deps.ids.ulid(), domain, reason, by: { oid: actor.oid, name: actor.name }, at: now, status: 'open', version: 0 };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'misrouteFlagRaised',
    domain,
    reason,
    visibility: 'staff',
  };
  const saved = await deps.submissionWriter.putFlag(id, { flag, expectedVersion: null }, [event]);
  return flagView(def, saved);
}

/**
 * The BA keeps or removes the domain. `remove` is an override applied in the same write as the resolution; the
 * routing the submitter sees is refreshed, and the removed domain's review is closed.
 */
export async function resolveMisrouteFlag(deps: WorkspaceDeps, actor: AuthContext, id: string, flagId: string, input: ResolveFlagRequest): Promise<ResolveFlagResponse> {
  const loaded = await loadSubmission(deps, id);
  const { ws, def, flags } = loaded;
  authorize('resolveFlag', actor, { submission: ws });
  const flag = flags.find((f) => f.id === flagId);
  if (!flag) throw notFound('That flag was not found.');
  const reason = input.reason.trim();
  if (reason === '') throw invalid('Say why you are resolving it this way.', { reason: ['Give a reason; the submitter can read it.'] });
  if (ws.version !== input.expectedVersion) {
    throw new DomainError('CONFLICT', 'This request changed since you loaded it. Reload and try again.', { currentVersion: ws.version, entity: 'submission' });
  }
  if (flag.status !== 'open') {
    const why = 'This flag was already resolved.';
    throw new DomainError('REQUIREMENT_UNMET', why, { blockedBy: [why] });
  }

  const now = deps.clock.now();
  const resolved: MisrouteFlagRecord = { ...flag, status: 'resolved', resolution: { kind: input.resolution, reason, by: { oid: actor.oid, name: actor.name }, at: now } };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'misrouteFlagResolved',
    domain: flag.domain,
    reason,
    visibility: 'staff',
    detail: { resolution: input.resolution, flagId: flag.id },
  };

  if (input.resolution === 'keep') {
    const saved = await deps.submissionWriter.putFlag(id, { flag: resolved, expectedVersion: flag.version }, [event]);
    return { version: ws.version, flag: flagView(def, saved), routing: buildRoutingPreview(def, { ...ws, misrouteFlags: flags.map((f) => (f.id === saved.id ? saved : f)) }, actor) };
  }

  // remove: the domain is overridden to "not routed" (or its manual decision flipped), in the same transaction.
  const rule = def.routing.rules.find((r) => r.domain === flag.domain);
  const decision = { routed: false, reason, by: actor.name, at: now };
  const key = rule?.mode === 'manual' ? 'manualDecisions' : 'overrides';
  const wasConfirmed = confirmationState(def, ws).state === 'confirmed';
  // The domain is also blocked for AI in this same write: it never adds it again (ADR-RA10).
  let next: WorkflowSubmission = withAiBlocked({ ...ws, [key]: { ...(ws[key] ?? {}), [flag.domain]: decision }, updatedAt: now }, flag.domain);
  const routing = currentRouting(def, next);
  // The submitter sees routing only as last confirmed (D-24). When it is confirmed, the new result is the confirmed one; otherwise the removed
  // domain and every domain its removal moves by count (Project Management) are refreshed together, and nothing else (never an unconfirmed draft).
  const published = wasConfirmed ? routing.results : publishAfterConfirmedChange(def, next, [flag.domain]);
  // The requester's own history says the domain was removed: no reason and no name of who removed it (the staff entry above keeps both).
  const removedEvent: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: ws.id,
    typeId: ws.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'routing.removed',
    domain: flag.domain,
    visibility: 'all',
    detail: { identityVisibleToSubmitter: false },
  };
  next = {
    ...next,
    routing: { ...(next.routing?.checkKept ? { checkKept: next.routing.checkKept } : {}), results: published, computedAt: now },
    // A reviewer's domain that is no longer routed stops waiting for sign-off.
    // Access is judged from the saved routing, so a review closes exactly when its domain is no longer routed in it (an unconfirmed override
    // of another domain is not published here, so its review stays as it is).
    domainReviews: next.domainReviews.map((r) => (published.some((x) => x.domain === r.domain && x.final === true) || r.closedAt !== undefined ? r : { ...r, closedAt: now })),
    // The BA's own resolution keeps a confirmed routing confirmed; it never confirms other pending changes.
    ...(wasConfirmed ? { extra: { ...next.extra, routingConfirmation: buildConfirmation(def, next, { oid: actor.oid, name: actor.name }, now) } } : {}),
  };
  const committed = await deps.submissionWriter.commit(toAggregate(next), ws.version, [event, removedEvent], [{ flag: resolved, expectedVersion: flag.version }]);
  const saved: MisrouteFlagRecord = { ...resolved, version: flag.version + 1 };
  return {
    version: committed.version,
    flag: flagView(def, saved),
    routing: buildRoutingPreview(def, { ...next, version: committed.version, misrouteFlags: flags.map((f) => (f.id === saved.id ? saved : f)) }, actor),
  };
}
