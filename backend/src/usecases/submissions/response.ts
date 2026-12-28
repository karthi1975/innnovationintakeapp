// Builds the response a person receives for a request: the submitter projection for the owner, the full
// record for staff, plus what they may edit and do next (from the workflow engine).
import { confirmedOutdated } from '../review/confirmInputs.ts';
import { summaryIsStaffOnly } from '../review/summaryAudience.ts';
import type { HistoryEvent } from '@intake/shared/ports/models';
import type { AuthContext } from '@intake/shared/ports/models';
import type { SubmissionResponse, TransitionAction } from '@intake/shared/api/submissions';
import { actorHoldsRole, actorMayRun, evaluateTransition, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { presentChecks, type AiCheckItem } from '@intake/shared/engine/checks/index';
import { errorName, safeId, type MetadataLogger } from '@intake/shared/ports/logger';
import type { SuggestionStore } from '@intake/shared/ports/ai';
import { isChecksTask, storedAiChecks } from '../../ai/tasks/aiChecks.ts';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { aiProvenanceLabel, projectForSubmitter, type ProjectableAttachment } from '@intake/shared/policy/index';
import type { Definition } from '@intake/shared/definitions/types';
import { forbidden } from '../../http/domainError.ts';
import { audienceFor, type LoadedSubmission } from './access.ts';
import type { SubmissionDeps } from './deps.ts';
import { extraBlockReasons } from '../workspace/guards.ts';
import type { AttachmentConfig } from '@intake/shared/api/attachments';
import type { AttachmentStore } from '@intake/shared/ports/attachments';
import type { DoorStore } from '@intake/shared/ports/doors';
import { buildScope, type DoorScope } from '../doors/scope.ts';
import { visibleFiles } from '../attachments/list.ts';
import { SUPPORTED_TRANSITIONS } from './supported.ts';
import { loadSponsorFacts, sponsorBlockReasons, sponsorDepsOf } from './sponsorFacts.ts';
import type { SponsorFacts } from '@intake/shared/engine/answers/index';

/** The submission ports, plus the door store when the caller has it (the HTTP deps always do). */
export type DoorAwareDeps = SubmissionDeps & { doors?: DoorStore; attachments?: AttachmentStore; attachmentConfig?: AttachmentConfig; aiSuggestions?: SuggestionStore; logger?: MetadataLogger };

/**
 * The AI checks stored for this request that may stand (see `presentChecks`): none unless the type's prefill task asks for checks.
 * The server never calls the AI here. Used by Send (what it enforces) and by the Send action (what it counts), so they agree.
 */
export async function storedChecksFor(store: SuggestionStore | undefined, def: Definition, ws: Pick<WorkflowSubmission, 'id'>): Promise<AiCheckItem[]> {
  return isChecksTask(def.aiTasks.find((c) => c.kind === 'prefill')) && store !== undefined ? storedAiChecks(await store.list(ws.id)) : [];
}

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
/** The draft's saves come before the send in the history, so a page is not small. */
export const SENT_AT_PAGE = 100;
const SENT_AT_MAX_PAGES = 3;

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

/**
 * When the request was sent: its first `submit` event. The record keeps only when the draft was started, so the history is read, oldest first,
 * only as far as that event and never more than a few pages. A draft (no reference yet) is not looked up. It is one line on a page, so a read
 * that fails never fails the answer (the step it follows may be saved already): it is logged and the field is left out.
 */
async function sentAtOf(deps: DoorAwareDeps, ws: Pick<WorkflowSubmission, 'id' | 'reference'>): Promise<string | undefined> {
  if (ws.reference === undefined) return undefined;
  try {
    let cursor: string | undefined;
    for (let i = 0; i < SENT_AT_MAX_PAGES; i += 1) {
      const page = await deps.submissionReader.history(ws.id, { staff: true }, { limit: SENT_AT_PAGE, ...(cursor ? { cursor } : {}) });
      const sent = page.items.find((e) => e.action === 'submit');
      if (sent) return sent.at;
      cursor = page.cursor;
      if (!cursor) break;
    }
  } catch (error) {
    try {
      deps.logger?.warn({ kind: 'error', route: safeId('submissions.sentAt'), code: 'INTERNAL', errName: errorName(error) });
    } catch {
      /* logging never throws */
    }
  }
  return undefined;
}

export function editableViewIds(def: Definition, ws: WorkflowSubmission, actor: AuthContext): string[] {
  const stage = def.workflow.stages.find((s) => s.id === ws.stage);
  return (stage?.editable ?? []).filter((e) => e.roles.some((r) => actorHoldsRole(actor, r, ws))).map((e) => e.viewId);
}

export function transitionActions(def: Definition, ws: WorkflowSubmission, actor: AuthContext, doors?: DoorScope, sponsors?: SponsorFacts, aiChecks: readonly AiCheckItem[] = []): TransitionAction[] {
  return def.workflow.transitions
    .filter((t) => SUPPORTED_TRANSITIONS.includes(t.id) && actorMayRun(actor, t, ws))
    .map((t): TransitionAction => {
      // A required reason is the caller's to supply, so it is not what blocks the step here.
      const d = evaluateTransition(def, ws, actor, t.id, { reason: 'placeholder' }, doors?.input, doors?.options);
      const extra = d.allowed ? [...extraBlockReasons(def, ws, t), ...sponsorBlockReasons(def, ws, t, sponsors)] : [];
      const allowed = d.allowed && extra.length === 0;
      // Check before Send: the count is honest even though `allowed` is true (the server cannot know which will be kept). It is the set
      // Send enforces: the word checks plus the stored AI checks that still stand.
      const pending = t.id === 'submit' && allowed && (def.questions.some((q) => q.cues !== undefined) || aiChecks.length > 0) ? presentChecks(def, ws.answers, aiChecks).length : 0;
      return {
        transitionId: t.id,
        label: t.label,
        allowed,
        ...(allowed ? {} : { code: d.allowed ? ('REQUIREMENT_UNMET' as const) : d.code }),
        reasons: d.allowed ? extra : d.reasons,
        reason: t.reason,
        ...(t.confirm !== undefined ? { confirm: t.confirm } : {}),
        ...(pending > 0 ? { pendingChecks: pending } : {}),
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

/** The owner's files: the same list the Files screen reads, as the projection takes them. */
async function filesForOwner(deps: DoorAwareDeps, actor: AuthContext, loaded: LoadedSubmission): Promise<ProjectableAttachment[]> {
  if (deps.attachments === undefined || deps.attachmentConfig === undefined) return [];
  const files = await visibleFiles({ attachments: deps.attachments, clock: deps.clock, attachmentConfig: deps.attachmentConfig }, actor, loaded);
  return files.map((f) => ({
    id: f.id,
    blobKey: '',
    displayName: f.displayName,
    contentType: f.contentType,
    size: f.size,
    status: f.status,
    uploadedBy: { name: f.uploadedBy.name },
    uploadedAt: f.uploadedAt,
    ...(f.documentKindId !== null ? { documentKind: loaded.def.documentKinds?.find((k) => k.id === f.documentKindId)?.label ?? f.documentKindId } : {}),
    ...(f.removal !== undefined ? { removedAt: f.removal.at } : {}),
  }));
}

export async function buildResponse(deps: DoorAwareDeps, actor: AuthContext, loaded: LoadedSubmission): Promise<SubmissionResponse> {
  const { ws, def } = loaded;
  const doors = await loadDoorScopeFor(deps, loaded);
  const base = { version: ws.version, definitionVersion: ws.definitionVersion, editableViewIds: editableViewIds(def, ws, actor), actions: transitionActions(def, ws, actor, doors, await loadSponsorFacts(sponsorDepsOf(deps), def), await storedChecksFor(deps.aiSuggestions, def, ws)) };
  if (audienceFor(actor, ws) === 'staff') {
    const provenance = staffProvenance(def, ws);
    const outdated = await confirmedOutdated(deps, def, ws);
    const sentAt = await sentAtOf(deps, ws);
    return { audience: 'staff', ...base, submission: ws, ...(sentAt !== undefined ? { sentAt } : {}), ...(provenance ? { provenance } : {}), ...(outdated ? { confirmedOutdated: outdated } : {}) };
  }
  const history = await loadAllHistory(deps, ws.id, false);
  const projected = projectForSubmitter(def, actor, { submission: ws, history, reviewDoors: doors?.input, attachments: await filesForOwner(deps, actor, loaded), confirmedOutdated: await confirmedOutdated(deps, def, ws), committeeSummaryStaffOnly: await summaryIsStaffOnly(deps.aiSuggestions, ws) });
  if (!projected.ok) throw forbidden(projected.reasons[0] ?? "You can only see requests you submitted.");
  return { audience: 'submitter', ...base, view: projected.view, decisionSeen: ws.decisionSeenAt !== undefined };
}
