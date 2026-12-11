// Builds the response a person receives for a request: the submitter projection for the owner, the full
// record for staff, plus what they may edit and do next (from the workflow engine).
import type { HistoryEvent } from '@intake/shared/ports/models';
import type { AuthContext } from '@intake/shared/ports/models';
import type { SubmissionResponse, TransitionAction } from '@intake/shared/api/submissions';
import { actorHoldsRole, actorMayRun, evaluateTransition, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { aiProvenanceLabel, projectForSubmitter } from '@intake/shared/policy/index';
import type { Definition } from '@intake/shared/definitions/types';
import { forbidden } from '../../http/domainError.ts';
import { audienceFor, type LoadedSubmission } from './access.ts';
import type { SubmissionDeps } from './deps.ts';
import { extraBlockReasons } from '../workspace/guards.ts';
import type { DoorStore } from '@intake/shared/ports/doors';
import { buildScope, type DoorScope } from '../doors/scope.ts';
import { SUPPORTED_TRANSITIONS } from './supported.ts';

/** The submission ports, plus the door store when the caller has it (the HTTP deps always do). */
export type DoorAwareDeps = SubmissionDeps & { doors?: DoorStore };

/**
 * The request together with its door state, for the engine; `undefined` when the definition has no door requirements,
 * in which case nothing is read and every engine call behaves exactly as before doors existed.
 */
export async function loadDoorScopeFor(deps: DoorAwareDeps, loaded: LoadedSubmission): Promise<DoorScope | undefined> {
  if ((loaded.def.doorRequirements ?? []).length === 0) return undefined;
  if (deps.doors === undefined) throw new Error('This request type has door requirements but the door store is not available.');
  return buildScope({ ...deps, doors: deps.doors }, loaded, await deps.doors.load(loaded.ws.id));
}

const HISTORY_PAGE = 200;
const HISTORY_MAX_PAGES = 25;

/** All events the audience may see (the projection needs the whole list to place the decision). */
export async function loadAllHistory(deps: Pick<SubmissionDeps, 'submissionReader'>, id: string, staff: boolean): Promise<HistoryEvent[]> {
  const out: HistoryEvent[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < HISTORY_MAX_PAGES; i += 1) {
    const page = await deps.submissionReader.history(id, { staff }, { limit: HISTORY_PAGE, ...(cursor ? { cursor } : {}) });
    out.push(...page.items);
    cursor = page.cursor;
    if (!cursor) break;
  }
  return out;
}

export function editableViewIds(def: Definition, ws: WorkflowSubmission, actor: AuthContext): string[] {
  const stage = def.workflow.stages.find((s) => s.id === ws.stage);
  return (stage?.editable ?? []).filter((e) => e.roles.some((r) => actorHoldsRole(actor, r, ws))).map((e) => e.viewId);
}

export function transitionActions(def: Definition, ws: WorkflowSubmission, actor: AuthContext, doors?: DoorScope): TransitionAction[] {
  return def.workflow.transitions
    .filter((t) => SUPPORTED_TRANSITIONS.includes(t.id) && actorMayRun(actor, t, ws))
    .map((t): TransitionAction => {
      // A required reason is the caller's to supply, so it is not what blocks the step here.
      const d = evaluateTransition(def, ws, actor, t.id, { reason: 'placeholder' }, doors?.input, doors?.options);
      const extra = d.allowed ? extraBlockReasons(def, ws, t) : [];
      const allowed = d.allowed && extra.length === 0;
      return {
        transitionId: t.id,
        label: t.label,
        allowed,
        ...(allowed ? {} : { code: d.allowed ? ('REQUIREMENT_UNMET' as const) : d.code }),
        reasons: d.allowed ? extra : d.reasons,
        reason: t.reason,
        ...(t.confirm !== undefined ? { confirm: t.confirm } : {}),
      };
    });
}

/** The third-person provenance line of each shown answer that came from an AI suggestion; undefined when there is none. */
function staffProvenance(def: Definition, ws: WorkflowSubmission): Record<string, string> | undefined {
  const shown = effectiveAnswers(def, ws.answers);
  const out: Record<string, string> = {};
  for (const [q, meta] of Object.entries(ws.answerMeta ?? {})) {
    const label = shown[q] !== undefined ? aiProvenanceLabel(meta, 'staff') : undefined;
    if (label !== undefined) out[q] = label;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export async function buildResponse(deps: DoorAwareDeps, actor: AuthContext, loaded: LoadedSubmission): Promise<SubmissionResponse> {
  const { ws, def } = loaded;
  const doors = await loadDoorScopeFor(deps, loaded);
  const base = { version: ws.version, definitionVersion: ws.definitionVersion, editableViewIds: editableViewIds(def, ws, actor), actions: transitionActions(def, ws, actor, doors) };
  if (audienceFor(actor, ws) === 'staff') {
    const provenance = staffProvenance(def, ws);
    return { audience: 'staff', ...base, submission: ws, ...(provenance ? { provenance } : {}) };
  }
  const history = await loadAllHistory(deps, ws.id, false);
  const projected = projectForSubmitter(def, actor, { submission: ws, history, attachments: [] });
  if (!projected.ok) throw forbidden(projected.reasons[0] ?? "You can only see requests you submitted.");
  return { audience: 'submitter', ...base, view: projected.view, decisionSeen: ws.decisionSeenAt !== undefined };
}
