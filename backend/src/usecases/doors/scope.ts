// A request together with its door state, as the engine reads it, and the requirement a door write is about.
import type { DoorRequirement } from '@intake/shared/definitions/doors';
import type { Definition } from '@intake/shared/definitions/types';
import { requirementStates, type DoorsInput, type RequirementStatus, type StateOptions } from '@intake/shared/engine/doors/index';
import { policyRequirementOf, type PolicyRequirement } from '@intake/shared/policy/doorContext';
import type { DoorState } from '@intake/shared/ports/doors';
import { notFound } from '../../http/domainError.ts';
import { loadSubmission, type LoadedSubmission } from '../submissions/access.ts';
import { committedAnswers, documentExtras } from './committed.ts';
import type { DoorDeps } from './deps.ts';

export interface DoorScope extends LoadedSubmission {
  state: DoorState;
  input: DoorsInput;
  options: StateOptions;
  statuses: RequirementStatus[];
}

export const emptyDoorState = (): DoorState => ({ answers: { answers: {}, answerMeta: {}, visibleAnswers: {}, answerRevs: {}, version: 0 }, progress: [], snapshots: [] });

const reads = (r: DoorRequirement, key: 'submittedAt' | 'governance'): boolean =>
  r.kind === 'producedDocument' && r.template.sections.some((s) => s.sources.some((x) => (key === 'governance' ? 'governance' in x : 'system' in x && x.system === key)));

/** The request's events, oldest first, only when a produced document reads something that comes from them. */
async function historyFor(deps: DoorDeps, def: Definition, id: string) {
  const reqs = def.doorRequirements ?? [];
  if (!reqs.some((r) => reads(r, 'submittedAt') || reads(r, 'governance'))) return [];
  const out = [];
  let cursor: string | undefined;
  do {
    const page = await deps.submissionReader.history(id, { staff: true }, { limit: 200, ...(cursor ? { cursor } : {}) });
    out.push(...page.items);
    cursor = page.cursor;
  } while (cursor);
  return out;
}

/**
 * The files tagged with a document kind (D09), read only when a requirement asks for a document. A scope rebuilt from an
 * earlier one (after a door write) keeps what that one read, so a write does not read the attachments twice.
 */
async function taggedFilesFor(deps: DoorDeps, loaded: LoadedSubmission): Promise<DoorsInput['taggedAttachments']> {
  const prior = (loaded as Partial<DoorScope>).input?.taggedAttachments;
  if (prior !== undefined) return prior;
  if (deps.attachments === undefined || !(loaded.def.doorRequirements ?? []).some((r) => r.kind === 'requiredDocument')) return [];
  const records = await deps.attachments.listBySubmission(loaded.ws.id);
  return records.flatMap((a) => (a.documentKindId === undefined || a.status === 'removed' ? [] : [{ id: a.id, documentKindId: a.documentKindId, status: a.status }]));
}

/** Everything the engine needs for one request, from an already loaded request and the stored door state. */
export async function buildScope(deps: DoorDeps, loaded: LoadedSubmission, state: DoorState): Promise<DoorScope> {
  const { def, ws } = loaded;
  const input: DoorsInput = { doorAnswers: state.answers, progress: state.progress, snapshots: state.snapshots, taggedAttachments: await taggedFilesFor(deps, loaded) };
  const hasProduced = (def.doorRequirements ?? []).some((r) => r.kind === 'producedDocument');
  const committed = committedAnswers(def, ws, state.answers);
  const entry = hasProduced ? await deps.definitions.getCatalogEntry(ws.typeId) : null;
  const options: StateOptions = hasProduced ? { committed, extras: documentExtras({ def, ws, committed, typeLabel: entry?.label, history: await historyFor(deps, def, ws.id) }) } : { committed };
  return { ...loaded, state, input, options, statuses: requirementStates(def, ws, input, options) };
}

export async function loadDoorScope(deps: DoorDeps, id: string): Promise<DoorScope> {
  const loaded = await loadSubmission(deps, id);
  // The Innovation definition has no door requirements: nothing is read from the door items.
  const state = (loaded.def.doorRequirements ?? []).length === 0 ? emptyDoorState() : await deps.doors.load(id);
  return buildScope(deps, loaded, state);
}

export function findRequirement(scope: DoorScope, requirementId: string): DoorRequirement {
  const r = (scope.def.doorRequirements ?? []).find((x) => x.id === requirementId);
  if (!r) throw notFound('That requirement does not exist.');
  return r;
}

export function statusOf(scope: DoorScope, r: DoorRequirement): RequirementStatus {
  const s = scope.statuses.find((x) => x.requirementId === r.id);
  if (!s) throw new Error(`no status for requirement ${r.id}`);
  return s;
}

export function policyRequirementFor(scope: DoorScope, r: DoorRequirement): PolicyRequirement {
  return policyRequirementOf(r, statusOf(scope, r), scope.ws.stage, scope.def.workflow.stages);
}
