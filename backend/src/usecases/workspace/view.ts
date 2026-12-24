// GET /api/submissions/{id}/workspace and GET /api/submissions/{id}/routing: what the BA screens need beyond the
// record itself. Staff only: it carries drafts and staff-only state the submitter must never see.
import type { AiRoutingCheckView, DomainState, RoutingPreview, WorkspaceView } from '@intake/shared/api/workspace';
import type { Definition } from '@intake/shared/definitions/types';
import { requirementStates, type DoorsInput } from '@intake/shared/engine/doors/index';
import { domainStates } from '@intake/shared/engine/progress/index';
import { signOffHash, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { authorize, loadSubmission } from '../submissions/access.ts';
import type { HistoryEvent } from '@intake/shared/ports/models';
import { loadAllHistory, type DoorAwareDeps } from '../submissions/response.ts';
import type { WorkspaceDeps } from './deps.ts';
import { openKeptChecks } from './keptChecks.ts';
import { buildRoutingPreview, carriedItems, flagView } from './preview.ts';
import { currentRouting } from './routingState.ts';
import { undoAvailability } from './undo.ts';

const CHECK_STATES: readonly string[] = ['added', 'none', 'skipped', 'failed', 'conflict'];

/** The newest `routing.aiChecked` event as a status (outcome, time, the domains added). Staff only: it never reaches the requester. */
export function aiRoutingCheckOf(events: readonly HistoryEvent[], label: (domain: string) => string, routedByAi: readonly string[] = []): AiRoutingCheckView | undefined {
  const e = [...events].reverse().find((x) => x.action === 'routing.aiChecked');
  const outcome = e?.detail?.['outcome'];
  if (!e || typeof outcome !== 'string' || !CHECK_STATES.includes(outcome)) return undefined;
  const added = e.detail?.['addedDomains'];
  const reason = e.detail?.['reason'];
  const addedNow = Array.isArray(added) ? added.filter((d): d is string => typeof d === 'string').map((domain) => ({ domain, label: label(domain) })) : [];
  const byAi = routedByAi.map((domain) => ({ domain, label: label(domain) }));
  return {
    state: outcome as AiRoutingCheckView['state'],
    at: e.at,
    ...(typeof reason === 'string' ? { reason } : {}),
    added: addedNow,
    routedByAi: byAi,
    line: aiRoutingLine(outcome as AiRoutingCheckView['state'], addedNow.map((a) => a.label), byAi.map((a) => a.label)),
  };
}

const nameList = (labels: readonly string[]): string => (labels.length <= 1 ? (labels[0] ?? '') : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`);

/**
 * The coordinator's status line: the request as it stands now. A domain AI added at any check that is still routed is named; a later
 * check that added nothing does not erase it, and a failed one is said in the same sentence. Null when there is nothing to say.
 */
export function aiRoutingLine(state: AiRoutingCheckView['state'], addedInLatest: readonly string[], routedByAi: readonly string[]): string | null {
  const failed = state === 'failed' || state === 'conflict';
  if (routedByAi.length > 0) {
    const said = `AI added ${nameList(routedByAi)} after reading the request`;
    return failed ? `${said}; the latest check could not finish.` : `${said}.`;
  }
  if (state === 'added' && addedInLatest.length > 0) return `AI added ${nameList(addedInLatest)} after reading the request; ${addedInLatest.length === 1 ? 'it was' : 'they were'} taken off.`;
  if (failed) return 'AI could not check this request. It is routed by the answers alone.';
  if (state === 'skipped') return null;
  return 'AI read the request and added no IT domain.';
}

/** What a sign-off is judged against for a type with door requirements: the door's own answers, one read. Undefined for a type without them. */
export async function doorsInputFor(deps: Pick<DoorAwareDeps, 'doors'>, def: Pick<Definition, 'doorRequirements'>, id: string): Promise<DoorsInput | undefined> {
  if ((def.doorRequirements ?? []).length === 0) return undefined;
  if (deps.doors === undefined) throw new Error('This request type has door requirements but the door store is not available.');
  const state = await deps.doors.load(id);
  return { doorAnswers: state.answers, progress: state.progress, snapshots: state.snapshots, taggedAttachments: [] };
}

/**
 * Where each routed IT domain stands (`domainStates`), with the sign-off hash on today's answers and the door states, so a stale sign-off
 * is `again` and `working` means a domain answer is saved. Empty until reviews have opened: before that the routing is only a preview.
 * `staff` adds who has each review and any open flag; leave it off for a reviewer, who gets names and states only.
 */
export function domainStatesFor(def: Definition, ws: WorkflowSubmission, doors: DoorsInput | undefined, staff: boolean): DomainState[] {
  if (ws.domainReviews.length === 0) return [];
  const routed = currentRouting(def, ws).results.filter((r) => r.final === true);
  const states = domainStates({
    domains: routed.map((r) => ({ domain: r.domain, label: r.domainLabel })),
    reviews: ws.domainReviews.map((r) => ({ domain: r.domain, status: r.status, openedAt: r.openedAt, signedOffAt: r.signedOffAt, answersHash: r.answersHash })),
    currentHash: (domain) => signOffHash(def, ws, domain, doors),
    items: doors === undefined ? undefined : requirementStates(def, ws, doors).map((s) => ({ domain: s.domain, state: s.state, touched: s.touched })),
    since: ws.stageEnteredAt,
  });
  if (!staff) return states;
  const open = new Set(ws.misrouteFlags.filter((f) => f.status === 'open').map((f) => f.domain));
  return states.map((s) => {
    const assignee = ws.domainReviews.find((r) => r.domain === s.domain)?.assignee;
    return { ...s, ...(assignee ? { assigneeName: assignee.name } : {}), ...(open.has(s.domain) ? { flagged: true as const } : {}) };
  });
}

export async function getRoutingPreview(deps: WorkspaceDeps, actor: AuthContext, id: string): Promise<RoutingPreview> {
  const { ws, def } = await loadSubmission(deps, id);
  // The matrix has no separate "staff read" row; the stage queue's row is exactly "BA or admin".
  authorize('stageQueue', actor, {});
  return buildRoutingPreview(def, ws, actor);
}

export async function getWorkspaceView(deps: DoorAwareDeps, actor: AuthContext, id: string): Promise<WorkspaceView> {
  const { ws, def, flags } = await loadSubmission(deps, id);
  authorize('stageQueue', actor, {});
  const history = await loadAllHistory(deps, id, true);
  const keptChecks = openKeptChecks(def, ws, actor);
  const routedByAi = currentRouting(def, ws).results.filter((r) => r.final === true && r.override?.source === 'ai').map((r) => r.domain);
  const aiRoutingCheck = aiRoutingCheckOf(history, (d) => def.domains.find((x) => x.id === d)?.label ?? d, routedByAi);
  const domains = ws.domainReviews.length > 0 ? domainStatesFor(def, ws, await doorsInputFor(deps, def, id), true) : [];
  return {
    submissionId: ws.id,
    version: ws.version,
    stage: { id: ws.stage, label: def.workflow.stages.find((s) => s.id === ws.stage)?.label ?? ws.stage },
    ...(ws.assignee ? { assignee: ws.assignee } : {}),
    assignedToMe: ws.assignee?.oid === actor.oid,
    carried: carriedItems(def, ws),
    pendingPublish: Object.entries(ws.answerMeta ?? {}).filter(([, m]) => m.pendingPublish === true).map(([q]) => q),
    routing: buildRoutingPreview(def, ws, actor),
    misrouteFlags: flags.map((f) => flagView(def, f)),
    undo: undoAvailability(def, ws, actor, history),
    ...(keptChecks.length > 0 ? { keptChecks } : {}),
    ...(aiRoutingCheck ? { aiRoutingCheck } : {}),
    ...(domains.length > 0 ? { domains } : {}),
  };
}
