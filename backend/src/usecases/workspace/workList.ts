// GET /api/queues/{typeId}/work: every open request of one type, with the reason it is here (ARCH-all-screens ADR-S1, ADR-S2).
// Who may ask is decided by the route's `stageQueue` action (coordinator, admin). One key-condition read per stage with a queue (and one COUNT
// each), then each request is loaded, at most `READ_AT_ONCE` at a time, and at most `MAX_ITEMS` are returned. No scan.
import type { DomainState, WorkItem, WorkListQuery, WorkListResponse, WorkReason } from '@intake/shared/api/workspace';
import type { Definition, Stage } from '@intake/shared/definitions/types';
import type { DoorsInput } from '@intake/shared/engine/doors/index';
import { keptChecksQueueReason } from '@intake/shared/engine/attention/index';
import { allRoutedSignedOff, reviewStatuses, type WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { AuthContext, SubmissionAggregate, SubmissionSummary } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import { fromAggregate } from '../submissions/access.ts';
import { publishedVersions } from '../submissions/publishedVersions.ts';
import type { DoorAwareDeps } from '../submissions/response.ts';
import { openKeptCount } from './keptChecks.ts';
import { READY_FOR_GOVERNANCE } from './queue.ts';
import { doorsInputFor, domainStatesFor } from './view.ts';

/** The most requests returned. A type with more says so (`truncated`) and keeps the oldest. */
export const MAX_ITEMS = 200;
/** The most requests read at the same time. */
export const READ_AT_ONCE = 20;
const PAGE = 100;
const DAY_MS = 86_400_000;
const GOVERNANCE_BODY_QUESTION = 'gov.body';

const NEEDS_YOU: ReadonlySet<WorkReason['kind']> = new Set(['conflict', 'flag', 'chooseReviewers', 'assessment', 'chooseBody']);

/** The reason in words, for the row's `attentionReason` (the same field the stage queue fills). */
export function workReasonText(why: WorkReason, conflicts = 1): string {
  switch (why.kind) {
    case 'conflict':
      return keptChecksQueueReason(conflicts);
    case 'flag':
      return `${why.label} says it is not for them`;
    case 'chooseReviewers':
      return why.answered ? 'The requester replied. Choose the reviewers' : 'Choose the reviewers';
    case 'assessment':
      return 'Assess it and choose the IT domains';
    case 'chooseBody':
      return READY_FOR_GOVERNANCE;
    case 'waitingDomains':
      return 'Waiting for the domain reviewers';
    case 'waitingRequester':
      return 'Waiting for the person who submitted it';
    case 'waitingGovernance':
      return `With ${why.body} for a decision`;
  }
}

function bodyLabel(def: Definition, ws: WorkflowSubmission): string {
  const value = ws.answers[GOVERNANCE_BODY_QUESTION];
  const id = typeof value === 'string' ? value : undefined;
  const q = def.questions.find((x) => x.id === GOVERNANCE_BODY_QUESTION);
  return (id !== undefined ? (q?.options?.find((o) => o.id === id)?.label ?? id) : undefined) ?? 'the governance body';
}

/** The one reason: the first that applies (conflict, flag, then by where the request is). */
function reasonFor(def: Definition, stage: Stage, agg: SubmissionAggregate, ws: WorkflowSubmission, doors: DoorsInput | undefined): { why: WorkReason; conflicts: number } {
  const conflicts = openKeptCount(agg.extra);
  if (conflicts > 0) return { why: { kind: 'conflict' }, conflicts };
  const flag = ws.misrouteFlags.find((f) => f.status === 'open');
  if (flag) return { why: { kind: 'flag', domain: flag.domain, label: def.domains.find((d) => d.id === flag.domain)?.label ?? flag.domain }, conflicts };
  if (stage.owner === 'submitter') return { why: { kind: 'waitingRequester' }, conflicts };
  if (stage.owner === 'routedDomains') {
    const signed = reviewStatuses(def, ws, doors).length > 0 && allRoutedSignedOff(def, ws, doors).ok;
    return { why: { kind: signed ? 'chooseBody' : 'waitingDomains' }, conflicts };
  }
  if (stage.id === 'triage') return { why: { kind: 'chooseReviewers', answered: ws.previousStage === 'moreInfo' }, conflicts };
  if (stage.id === 'governance') return { why: { kind: 'waitingGovernance', body: bodyLabel(def, ws) }, conflicts };
  return { why: { kind: 'assessment' }, conflicts };
}

/** The oldest open wait behind the reason. */
function sinceOf(why: WorkReason, ws: WorkflowSubmission, domains: readonly DomainState[]): string {
  if (why.kind === 'flag') return ws.misrouteFlags.find((f) => f.status === 'open')?.at ?? ws.stageEnteredAt;
  if (why.kind === 'chooseBody' && domains.length > 0) return [...domains].map((d) => d.since).sort().at(-1) ?? ws.stageEnteredAt;
  if (why.kind === 'waitingDomains') return domains.filter((d) => d.state !== 'signedOff').map((d) => d.since).sort()[0] ?? ws.stageEnteredAt;
  return ws.stageEnteredAt;
}

/** Runs `fn` over `xs`, with at most `limit` in flight, keeping the order of `xs`. */
async function pooled<T, R>(xs: readonly T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(xs.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (let i = next++; i < xs.length; i = next++) out[i] = await fn(xs[i] as T);
  };
  await Promise.all(Array.from({ length: Math.min(limit, xs.length) }, worker));
  return out;
}

export async function listWork(deps: DoorAwareDeps, actor: AuthContext, typeId: string, query: WorkListQuery): Promise<WorkListResponse> {
  const entry = await deps.definitions.getCatalogEntry(typeId);
  if (!entry) throw notFound('That request type does not exist.');
  const current = await deps.definitions.getPublished(typeId);
  if (!current) throw new DomainError('TYPE_NOT_AVAILABLE', `${entry.label} requests cannot be started yet, so there is no work list.`);
  const mineOnly = query.assignedToMe === true;
  // The stages of every version: a request of an earlier version may be in a stage the current one has not.
  const stages = new Set((await publishedVersions(deps.definitions, current)).flatMap((d) => d.workflow.stages.filter((s) => s.queue === true && s.kind === 'active').map((s) => s.id)));

  // The index gives the stage, the assignee and the time in the stage: enough to choose which requests to load.
  const picked: SubmissionSummary[] = [];
  let total = 0;
  for (const stage of stages) {
    total += await deps.submissionReader.countByStage(typeId, stage, mineOnly ? { assigneeOid: actor.oid } : {});
    let cursor: string | undefined;
    let taken = 0;
    do {
      const page = await deps.submissionReader.listByStage(typeId, stage, { limit: PAGE, ...(cursor ? { cursor } : {}) });
      for (const s of mineOnly ? page.items.filter((i) => i.assigneeOid === actor.oid) : page.items) {
        if (taken >= MAX_ITEMS) break;
        picked.push(s);
        taken += 1;
      }
      cursor = taken >= MAX_ITEMS ? undefined : page.cursor;
    } while (cursor);
  }
  const chosen = picked.sort((a, b) => a.stageEnteredAt.localeCompare(b.stageEnteredAt) || a.id.localeCompare(b.id)).slice(0, MAX_ITEMS);

  const now = Date.parse(deps.clock.now());
  const rows = (
    await pooled(chosen, READ_AT_ONCE, async (s): Promise<WorkItem | null> => {
      const agg = await deps.submissionReader.load(s.id);
      if (agg === null) return null;
      const loaded = await fromAggregate(deps, agg, await deps.submissionReader.listMisrouteFlags(s.id));
      const stage = loaded.def.workflow.stages.find((x) => x.id === agg.stage);
      if (stage === undefined) return null;
      const doors = await doorsInputFor(deps, loaded.def, agg.id);
      const { why, conflicts } = reasonFor(loaded.def, stage, agg, loaded.ws, doors);
      const domains = domainStatesFor(loaded.def, loaded.ws, doors, true);
      const assignee = s.assigneeName !== undefined ? { ...(s.assigneeOid !== undefined ? { oid: s.assigneeOid } : {}), name: s.assigneeName } : undefined;
      return {
        id: agg.id,
        typeId: agg.typeId,
        ...(agg.reference !== undefined ? { reference: agg.reference } : {}),
        title: agg.title,
        submitterName: agg.submitter.name,
        stage: { id: stage.id, label: stage.label },
        ...(assignee ? { assignee } : {}),
        assignedToMe: s.assigneeOid === actor.oid,
        stageEnteredAt: agg.stageEnteredAt,
        ageDays: Math.max(0, Math.floor((now - Date.parse(agg.stageEnteredAt)) / DAY_MS)),
        updatedAt: agg.updatedAt,
        version: agg.version,
        attentionReason: workReasonText(why, conflicts),
        routedDomains: s.finalDomains,
        group: NEEDS_YOU.has(why.kind) ? 'needsYou' : 'waiting',
        why,
        since: sinceOf(why, loaded.ws, domains),
        ...(domains.length > 0 ? { domains } : {}),
      };
    })
  ).filter((r): r is WorkItem => r !== null);
  rows.sort((a, b) => a.since.localeCompare(b.since) || a.id.localeCompare(b.id));
  return { typeId, items: rows, total, ...(total > rows.length ? { truncated: true as const } : {}) };
}
