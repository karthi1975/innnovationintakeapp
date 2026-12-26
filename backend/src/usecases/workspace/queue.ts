// GET /api/queues/{typeId}/stages/{stage}: the BA's work queue for one type and stage. One key-condition query on
// the stage index per page; "assigned to me" is applied to the projected assignee, never by scanning.
import type { QueueItem, QueueQuery, QueueResponse } from '@intake/shared/api/workspace';
import type { Definition, Stage } from '@intake/shared/definitions/types';
import { attention, keptChecksQueueReason } from '@intake/shared/engine/attention/index';
import type { DoorsInput } from '@intake/shared/engine/doors/index';
import { allRoutedSignedOff, reviewStatuses } from '@intake/shared/engine/workflow/index';
import type { AuthContext, SubmissionSummary } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { fromAggregate } from '../submissions/access.ts';
import { publishedVersions } from '../submissions/publishedVersions.ts';
import type { DoorAwareDeps } from '../submissions/response.ts';
import { openKeptCount } from './keptChecks.ts';

const DEFAULT_LIMIT = 50;
/** One request for "assigned to me" reads at most this many index pages before returning what it has. */
const MAX_FETCHES = 10;
const DAY_MS = 86_400_000;
/** The row for a request every routed domain has signed off and nobody has flagged (it waits for the coordinator now). */
export const READY_FOR_GOVERNANCE = 'Every IT domain has signed off. Ready for governance.';

/** In words, why this request is in the BA's queue now. Derived from the attention engine for BA-owned stages. */
function attentionReason(stage: Stage, item: SubmissionSummary, actor: AuthContext, openKept = 0, ready = false): string {
  // An open kept check (ARCH-ai-assistance 2.2) is the coordinator's to look at in any active stage, with the domains or not.
  if (stage.kind === 'active' && openKept > 0) return keptChecksQueueReason(openKept);
  if (stage.kind === 'terminal') return 'Nothing is waiting';
  if (stage.owner === 'submitter') return 'Waiting for the person who submitted it';
  if (stage.owner === 'routedDomains') return ready ? READY_FOR_GOVERNANCE : 'Waiting for the domain reviewers';
  const a = attention({ kind: 'submission', stageKind: stage.kind, stageOwner: stage.owner, ownerOid: '', assigneeOid: item.assigneeOid });
  const assigned = item.assigneeOid !== undefined || item.assigneeName !== undefined;
  if (!assigned) return a?.label ?? 'Unassigned';
  if (item.assigneeOid === actor.oid) return 'Waiting for you';
  return `Assigned to ${item.assigneeName ?? 'someone else'}`;
}

export async function listQueue(deps: DoorAwareDeps, actor: AuthContext, typeId: string, stageId: string, query: QueueQuery): Promise<QueueResponse> {
  const entry = await deps.definitions.getCatalogEntry(typeId);
  if (!entry) throw notFound('That request type does not exist.');
  const current = await deps.definitions.getPublished(typeId);
  if (!current) throw new DomainError('TYPE_NOT_AVAILABLE', `${entry.label} requests cannot be started yet, so there is no queue.`);
  const withQueue = (d: Definition): Stage | undefined => d.workflow.stages.find((s) => s.id === stageId && s.queue);
  // A stage only an earlier version has still holds the requests of that version.
  const def = withQueue(current) ? current : (await publishedVersions(deps.definitions, current)).find(withQueue);
  const stage = def && withQueue(def);
  if (!def || !stage) throw invalid('That stage has no queue.', { stage: [`"${stageId}" has no work queue in ${entry.label}. Pick one of the stage tabs.`] });

  const limit = query.limit ?? DEFAULT_LIMIT;
  const mineOnly = query.assignedToMe === true;
  const items: SubmissionSummary[] = [];
  let cursor = query.cursor;
  for (let fetches = 0; fetches < MAX_FETCHES; fetches += 1) {
    const page = await deps.submissionReader.listByStage(typeId, stageId, { limit, ...(cursor ? { cursor } : {}) });
    items.push(...(mineOnly ? page.items.filter((i) => i.assigneeOid === actor.oid) : page.items));
    cursor = page.cursor;
    if (!cursor || !mineOnly || items.length >= limit) break;
  }

  const total = await deps.submissionReader.countByStage(typeId, stageId, mineOnly ? { assigneeOid: actor.oid } : {});

  // Open kept checks live on the request itself (the index projection carries no such field), so they are read only for a
  // definition that has check cues and only for the rows of this page of an active stage.
  const openKept = new Map<string, number>();
  if (stage.kind === 'active' && def.questions.some((q) => q.cues !== undefined)) {
    await Promise.all(
      items.map(async (s) => {
        const agg = await deps.submissionReader.load(s.id);
        const n = agg === null ? 0 : openKeptCount(agg.extra);
        if (n > 0) openKept.set(s.id, n);
      }),
    );
  }

  // Ready for governance: only for a stage the routed domains own, one keyed read per row of this page (sign-offs are judged
  // against the door's own answers where the type has door requirements, as the domain queue does).
  const ready = new Set<string>();
  if (stage.kind === 'active' && stage.owner === 'routedDomains') {
    await Promise.all(
      items.map(async (s) => {
        const agg = await deps.submissionReader.load(s.id);
        if (agg === null) return;
        const loaded = await fromAggregate(deps, agg, await deps.submissionReader.listMisrouteFlags(s.id));
        if (loaded.ws.misrouteFlags.some((f) => f.status === 'open')) return;
        let doorInput: DoorsInput | undefined;
        if ((loaded.def.doorRequirements ?? []).length > 0 && deps.doors !== undefined) {
          const state = await deps.doors.load(s.id);
          doorInput = { doorAnswers: state.answers, progress: state.progress, snapshots: state.snapshots, taggedAttachments: [] };
        }
        if (reviewStatuses(loaded.def, loaded.ws, doorInput).length > 0 && allRoutedSignedOff(loaded.def, loaded.ws, doorInput).ok) ready.add(s.id);
      }),
    );
  }

  const now = Date.parse(deps.clock.now());
  const rows = items.map((s): QueueItem => {
    const assignee = s.assigneeName !== undefined ? { ...(s.assigneeOid !== undefined ? { oid: s.assigneeOid } : {}), name: s.assigneeName } : undefined;
    return {
      id: s.id,
      typeId: s.typeId,
      ...(s.reference !== undefined ? { reference: s.reference } : {}),
      title: s.title,
      submitterName: s.submitterName,
      stage: { id: stage.id, label: stage.label },
      ...(assignee ? { assignee } : {}),
      assignedToMe: s.assigneeOid === actor.oid,
      stageEnteredAt: s.stageEnteredAt,
      ageDays: Math.max(0, Math.floor((now - Date.parse(s.stageEnteredAt)) / DAY_MS)),
      updatedAt: s.updatedAt,
      version: s.version,
      attentionReason: attentionReason(stage, s, actor, openKept.get(s.id) ?? 0, ready.has(s.id)),
      routedDomains: s.finalDomains,
    };
  });
  return { items: rows, total, ...(cursor ? { cursor } : {}), typeId, stage: { id: stage.id, label: stage.label } };
}
