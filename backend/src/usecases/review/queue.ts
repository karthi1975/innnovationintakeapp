// GET /api/queues/{typeId}/domains/{domain}: the requests routed to one domain, one status at a time. One
// key-condition query on the domain index per page, one COUNT per status for the total and the tab badges, and one
// keyed read per row for what the index does not project (assignee, sign-off, routing reason). No scan.
import type { DomainQueueItem, DomainQueueQuery, DomainQueueResponse, ReviewStatus } from '@intake/shared/api/review';
import type { Definition, DomainId } from '@intake/shared/definitions/types';
import type { DoorsInput } from '@intake/shared/engine/doors/index';
import type { DomainReviewState } from '@intake/shared/engine/workflow/index';
import type { AuthContext, SubmissionSummary } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { authorize, fromAggregate } from '../submissions/access.ts';
import type { DoorAwareDeps } from '../submissions/response.ts';
import { isRemovedReview } from './removed.ts';
import { displayStatus, domainLabelOf, routedReason } from './view.ts';

const DEFAULT_LIMIT = 50;
const DAY_MS = 86_400_000;
export const REVIEW_STATUSES: readonly ReviewStatus[] = ['awaiting', 'needsReReview', 'signedOff'];

export async function listDomainQueue(deps: DoorAwareDeps, actor: AuthContext, typeId: string, domain: DomainId, query: DomainQueueQuery): Promise<DomainQueueResponse> {
  // Who first: a reviewer of another domain learns nothing about this one, not even whether the type exists.
  authorize('domainQueue', actor, { domain });
  const entry = await deps.definitions.getCatalogEntry(typeId);
  if (!entry) throw notFound('That request type does not exist.');
  const current = await deps.definitions.getPublished(typeId);
  if (!current) throw new DomainError('TYPE_NOT_AVAILABLE', `${entry.label} requests cannot be started yet, so there is no queue.`);
  if (!current.domains.some((d) => d.id === domain)) throw invalid('That review domain does not exist.', { domain: [`"${domain}" is not a review domain of ${entry.label}.`] });

  const status = query.status ?? 'awaiting';
  const limit = query.limit ?? DEFAULT_LIMIT;
  const page = await deps.submissionReader.listByDomain(typeId, domain, status, { limit, ...(query.cursor ? { cursor: query.cursor } : {}) });
  const [awaiting, needsReReview, signedOff] = await Promise.all(REVIEW_STATUSES.map((s) => deps.submissionReader.countByDomain(typeId, domain, s)));
  const counts: Record<ReviewStatus, number> = { awaiting: awaiting ?? 0, needsReReview: needsReReview ?? 0, signedOff: signedOff ?? 0 };

  const defs = new Map<number, Definition>();
  const now = Date.parse(deps.clock.now());
  const items: DomainQueueItem[] = [];
  let dropped = false;
  for (const s of page.items) {
    const row = await rowFor(deps, actor, s, domain, defs, now);
    if (row) items.push(row);
    else dropped = true;
  }
  // A leftover open review of a domain that is no longer routed (an older send did not close it) is stored under its status key, so the
  // key counts it. Once one is seen the tab counts are made exact by reading each status in full; the rare path, and it ends when the request is next saved.
  if (dropped) {
    for (const st of REVIEW_STATUSES) counts[st] = await exactCount(deps, actor, typeId, domain, st, defs, now);
  }
  return { items, total: counts[status], ...(page.cursor ? { cursor: page.cursor } : {}), typeId, domain: { id: domain, label: domainLabelOf(current, domain) }, status, counts };
}

async function exactCount(deps: DoorAwareDeps, actor: AuthContext, typeId: string, domain: DomainId, status: ReviewStatus, defs: Map<number, Definition>, now: number): Promise<number> {
  let n = 0;
  let cursor: string | undefined;
  do {
    const page = await deps.submissionReader.listByDomain(typeId, domain, status, { limit: 100, ...(cursor ? { cursor } : {}) });
    for (const s of page.items) if (await rowFor(deps, actor, s, domain, defs, now)) n += 1;
    cursor = page.cursor;
  } while (cursor);
  return n;
}

async function rowFor(deps: DoorAwareDeps, actor: AuthContext, s: SubmissionSummary, domain: DomainId, defs: Map<number, Definition>, now: number): Promise<DomainQueueItem | null> {
  const agg = await deps.submissionReader.load(s.id);
  const review = agg?.domainReviews.find((r) => r.domain === domain) as DomainReviewState | undefined;
  if (!agg || !review) return null;
  let def = defs.get(agg.definitionVersion);
  if (!def) {
    const found = await deps.definitions.getPublished(agg.typeId, agg.definitionVersion);
    if (!found) throw new Error(`definition ${agg.typeId} v${agg.definitionVersion} is missing`);
    def = found;
    defs.set(agg.definitionVersion, def);
  }
  const { ws } = await fromAggregate(deps, agg);
  // An orphan left by an older send (its domain is not routed any more) is not anyone's work, whatever key it is stored under.
  if (isRemovedReview(ws, review)) return null;
  // A sign-off on a door-bearing type is judged against the door's own answers: one door read per row, only for such types.
  const doorInput = (def.doorRequirements ?? []).length > 0 ? await doorsInputOf(deps, agg.id) : undefined;
  const stage = def.workflow.stages.find((x) => x.id === agg.stage);
  return {
    id: agg.id,
    typeId: agg.typeId,
    ...(agg.reference !== undefined ? { reference: agg.reference } : {}),
    title: agg.title,
    submitterName: agg.submitter.name,
    stage: { id: agg.stage, label: stage?.label ?? agg.stage },
    domain,
    reviewStatus: displayStatus(def, ws, review, doorInput),
    ...(review.assignee ? { assignee: { oid: review.assignee.oid, name: review.assignee.name } } : {}),
    assignedToMe: review.assignee?.oid === actor.oid,
    version: review.version ?? 0,
    openedAt: review.openedAt,
    ageDays: Math.max(0, Math.floor((now - Date.parse(review.openedAt)) / DAY_MS)),
    routedReason: routedReason(def, ws, domain),
    ...(review.status === 'signedOff' && review.signedOffBy && review.signedOffAt ? { signedOff: { by: review.signedOffBy, at: review.signedOffAt } } : {}),
    updatedAt: agg.updatedAt,
  };
}

async function doorsInputOf(deps: DoorAwareDeps, id: string): Promise<DoorsInput> {
  if (deps.doors === undefined) throw new Error('This request type has door requirements but the door store is not available.');
  const state = await deps.doors.load(id);
  return { doorAnswers: state.answers, progress: state.progress, snapshots: state.snapshots, taggedAttachments: [] };
}
