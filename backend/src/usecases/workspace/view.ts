// GET /api/submissions/{id}/workspace and GET /api/submissions/{id}/routing: what the BA screens need beyond the
// record itself. Staff only: it carries drafts and staff-only state the submitter must never see.
import type { RoutingPreview, WorkspaceView } from '@intake/shared/api/workspace';
import type { AuthContext } from '@intake/shared/ports/models';
import { authorize, loadSubmission } from '../submissions/access.ts';
import { loadAllHistory } from '../submissions/response.ts';
import type { WorkspaceDeps } from './deps.ts';
import { openKeptChecks } from './keptChecks.ts';
import { buildRoutingPreview, carriedItems, flagView } from './preview.ts';
import { undoAvailability } from './undo.ts';

export async function getRoutingPreview(deps: WorkspaceDeps, actor: AuthContext, id: string): Promise<RoutingPreview> {
  const { ws, def } = await loadSubmission(deps, id);
  // The matrix has no separate "staff read" row; the stage queue's row is exactly "BA or admin".
  authorize('stageQueue', actor, {});
  return buildRoutingPreview(def, ws, actor);
}

export async function getWorkspaceView(deps: WorkspaceDeps, actor: AuthContext, id: string): Promise<WorkspaceView> {
  const { ws, def, flags } = await loadSubmission(deps, id);
  authorize('stageQueue', actor, {});
  const history = await loadAllHistory(deps, id, true);
  const keptChecks = openKeptChecks(def, ws, actor);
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
  };
}
