// GET /api/queues/{typeId}/domains/{domain}: the requests routed to one domain, one status at a time. One
// key-condition query on the domain index per page, one COUNT per status for the total and the tab badges, and one
// keyed read per row for what the index does not project (assignee, sign-off, routing reason). No scan.
import type { DomainQueueItem, DomainQueueQuery, DomainQueueResponse, ReviewStatus } from '@intake/shared/api/review';
import type { Definition, DomainId } from '@intake/shared/definitions/types';
import type { DomainReviewState } from '@intake/shared/engine/workflow/index';
import type { AuthContext, SubmissionSummary } from '@intake/shared/ports/models';
import { DomainError, invalid, notFound } from '../../http/domainError.ts';
import { authorize, fromAggregate } from '../submissions/access.ts';
import { publishedVersions } from '../submissions/publishedVersions.ts';
import type { DoorAwareDeps } from '../submissions/response.ts';
import { isRemovedReview } from './removed.ts';
import { doorsInputFor, domainStatesFor } from '../workspace/view.ts';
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
  // A request stays on the version it was sent on: a domain only an earlier version has still has its requests.
  const versions = await publishedVersions(deps.definitions, current);
  const named = versions.find((d) => d.domains.some((x) => x.id === domain));
  if (!named) throw invalid('That review domain does not exist.', { domain: [`"${domain}" is not a review domain of ${entry.label}.`] });

  const status = query.status ?? 'awaiting';
  const limit = query.limit ?? DEFAULT_LIMIT;
  // Only a request in a stage where sign-off is open is work for a domain. A request back with the coordinator, closed or not taken forward
  // keeps its reviews stored as they were (they come back when it is sent again), so they are left out here, on reading, by the stage the row
  // carries (every write of a request rewrites its reviews with its summary). No review is loaded for a row that is left out.
  // Judged by the request's own version, as its own page is.
  const closed = new Map(versions.map((d) => [d.version, new Set(d.workflow.stages.filter((s) => s.signOffOpen !== true).map((s) => s.id))]));
  const isOpen = (s: SubmissionSummary): boolean => !(closed.get(s.definitionVersion)?.has(s.stage) ?? false);
  const first = status === 'signedOff' ? undefined : await readOpen(deps, typeId, domain, status, limit, query.cursor, isOpen);
  const signedOffPage = status === 'signedOff' ? await deps.submissionReader.listByDomain(typeId, domain, status, { limit, ...(query.cursor ? { cursor: query.cursor } : {}) }) : undefined;
  const page = first?.page ?? (signedOffPage as { items: SubmissionSummary[]; cursor?: string | undefined });
  // The tab counts. `awaiting` and `needsReReview` are the rows in an open stage: counted from the bucket's own rows (the page itself when it
  // held the whole bucket, else one read of the bucket, 100 to a read), `signedOff` stays one COUNT.
  const bucket = async (st: ReviewStatus): Promise<{ raw: number; open: number }> => {
    if (st === status && first?.whole) return first.whole;
    const rows = await scanBucket(deps, typeId, domain, st);
    return { raw: rows.length, open: rows.filter(isOpen).length };
  };
  const [awaiting, needsReReview, signedOff] = await Promise.all([bucket('awaiting'), bucket('needsReReview'), deps.submissionReader.countByDomain(typeId, domain, 'signedOff')]);
  const counts: Record<ReviewStatus, number> = { awaiting: awaiting.open, needsReReview: needsReReview.open, signedOff };
  // A page that ends where later rows are all left out must not point at an empty page: look ahead only when this bucket has rows left out.
  let nextCursor = page.cursor;
  if (first && nextCursor !== undefined && (status === 'awaiting' ? awaiting : needsReReview).raw !== (status === 'awaiting' ? awaiting : needsReReview).open) {
    nextCursor = (await moreOpen(deps, typeId, domain, status, nextCursor, isOpen)) ? nextCursor : undefined;
  }

  const defs = new Map<number, Definition>();
  const now = Date.parse(deps.clock.now());
  // A sign-off the domain's own door answers or files have outdated since is "needs another look", though nothing stored says so (a door write is
  // not a write of the request). Judged here, only when something is signed off, and only for the two reads it changes: the `awaiting` read
  // (the default, and the one that is read most) stays one query and three counts, and its `counts` are the stored ones.
  const stale = (status !== 'awaiting' && counts.signedOff > 0 ? await staleSignOffs(deps, actor, typeId, domain, versions, defs, now) : []);
  const staleIds = new Set(stale.map((r) => r.id));
  counts.signedOff -= stale.length;
  counts.needsReReview += stale.length;
  const items: DomainQueueItem[] = [];
  let dropped = false;
  for (const s of page.items) {
    if (status === 'signedOff' && staleIds.has(s.id)) continue;
    const row = await rowFor(deps, actor, s, domain, defs, now);
    if (row) items.push(row);
    else dropped = true;
  }
  // They join the first page of the needs-another-look read (which can then hold more than `limit`: at most the requests still open).
  if (status === 'needsReReview' && query.cursor === undefined) items.unshift(...stale);
  // A leftover open review of a domain that is no longer routed (an older send did not close it) is stored under its status key, so the
  // key counts it. Once one is seen the tab counts are made exact by reading each status in full; the rare path, and it ends when the request is next saved.
  if (dropped) {
    for (const st of REVIEW_STATUSES) counts[st] = await exactCount(deps, actor, typeId, domain, st, defs, now, st === 'signedOff' ? undefined : isOpen);
    counts.signedOff -= stale.length;
    counts.needsReReview += stale.length;
  }
  return { items, total: counts[status], ...(nextCursor ? { cursor: nextCursor } : {}), typeId, domain: { id: domain, label: domainLabelOf(named, domain) }, status, counts };
}

interface OpenPage {
  page: { items: SubmissionSummary[]; cursor?: string | undefined };
  /** Set when this one read held the whole bucket: its rows, and how many were in an open stage. */
  whole?: { raw: number; open: number } | undefined;
}

/**
 * One page of a bucket without the rows of closed stages. It reads on until the page holds `limit` rows or the bucket ends (each read asks only
 * for what is still missing, so the cursor is exact), so a page is never short or empty because of what was left out.
 */
async function readOpen(deps: DoorAwareDeps, typeId: string, domain: DomainId, status: ReviewStatus, limit: number, cursor: string | undefined, isOpen: (s: SubmissionSummary) => boolean): Promise<OpenPage> {
  const items: SubmissionSummary[] = [];
  let at = cursor;
  let raw = 0;
  let next: string | undefined;
  do {
    const page = await deps.submissionReader.listByDomain(typeId, domain, status, { limit: Math.max(1, limit - items.length), ...(at ? { cursor: at } : {}) });
    raw += page.items.length;
    items.push(...page.items.filter(isOpen));
    next = page.cursor;
    at = next;
  } while (next && items.length < limit);
  return { page: { items, ...(next ? { cursor: next } : {}) }, ...(cursor === undefined && next === undefined ? { whole: { raw, open: items.length } } : {}) };
}

/** Whether any row after `cursor` is in an open stage. */
async function moreOpen(deps: DoorAwareDeps, typeId: string, domain: DomainId, status: ReviewStatus, cursor: string, isOpen: (s: SubmissionSummary) => boolean): Promise<boolean> {
  let at: string | undefined = cursor;
  do {
    const page = await deps.submissionReader.listByDomain(typeId, domain, status, { limit: 50, cursor: at });
    if (page.items.some(isOpen)) return true;
    at = page.cursor;
  } while (at);
  return false;
}

/** Every row of one bucket (summaries only, 100 to a read). */
async function scanBucket(deps: DoorAwareDeps, typeId: string, domain: DomainId, status: ReviewStatus): Promise<SubmissionSummary[]> {
  const out: SubmissionSummary[] = [];
  let cursor: string | undefined;
  do {
    const page = await deps.submissionReader.listByDomain(typeId, domain, status, { limit: 100, ...(cursor ? { cursor } : {}) });
    out.push(...page.items);
    cursor = page.cursor;
  } while (cursor);
  return out;
}

/** The stages in which a sign-off still counts: the IT domains' own stage, and governance. Later stages are decided, and earlier ones send the request again. */
const holdsSignOffs = (s: Definition['workflow']['stages'][number]): boolean => s.kind === 'active' && (s.owner === 'routedDomains' || s.id === 'governance');

/**
 * Signed-off reviews of this domain on requests still in domain review or governance whose sign-off is out of date. Cost: one key read per 100
 * open requests of the type in those stages, the same for this domain's two open buckets (to leave out what is not signed off), and one load
 * per signed-off open request (and its door read for a type with door requirements). Nothing is read when nothing is signed off.
 */
async function staleSignOffs(deps: DoorAwareDeps, actor: AuthContext, typeId: string, domain: DomainId, versions: readonly Definition[], defs: Map<number, Definition>, now: number): Promise<DomainQueueItem[]> {
  const all = async (read: (cursor: string | undefined) => Promise<{ items: SubmissionSummary[]; cursor?: string | undefined }>): Promise<SubmissionSummary[]> => {
    const out: SubmissionSummary[] = [];
    let cursor: string | undefined;
    do {
      const page = await read(cursor);
      out.push(...page.items);
      cursor = page.cursor;
    } while (cursor);
    return out;
  };
  const open = new Set<string>();
  for (const st of new Set(versions.flatMap((d) => d.workflow.stages.filter(holdsSignOffs).map((s) => s.id)))) {
    for (const s of await all((cursor) => deps.submissionReader.listByStage(typeId, st, { limit: 100, ...(cursor ? { cursor } : {}) }))) if (s.finalDomains.length === 0 || s.finalDomains.includes(domain)) open.add(s.id);
  }
  if (open.size === 0) return [];
  for (const st of ['awaiting', 'needsReReview'] as const) {
    for (const s of await all((cursor) => deps.submissionReader.listByDomain(typeId, domain, st, { limit: 100, ...(cursor ? { cursor } : {}) }))) open.delete(s.id);
  }
  const rows: DomainQueueItem[] = [];
  for (const id of open) {
    const agg = await deps.submissionReader.load(id);
    const review = agg?.domainReviews.find((r) => r.domain === domain);
    // A sign-off with no stored hash is out of date, as it is on the review page and in governance (`signOffIsCurrent`): `rowFor` judges it.
    if (!agg || review?.status !== 'signedOff') continue;
    const row = await rowFor(deps, actor, { id, typeId, stage: agg.stage } as SubmissionSummary, domain, defs, now);
    if (row?.reviewStatus === 'stale') rows.push(row);
  }
  return rows.sort((a, b) => a.openedAt.localeCompare(b.openedAt) || a.id.localeCompare(b.id));
}

async function exactCount(deps: DoorAwareDeps, actor: AuthContext, typeId: string, domain: DomainId, status: ReviewStatus, defs: Map<number, Definition>, now: number, isOpen?: (s: SubmissionSummary) => boolean): Promise<number> {
  let n = 0;
  let cursor: string | undefined;
  do {
    const page = await deps.submissionReader.listByDomain(typeId, domain, status, { limit: 100, ...(cursor ? { cursor } : {}) });
    for (const s of page.items) if ((isOpen === undefined || isOpen(s)) && (await rowFor(deps, actor, s, domain, defs, now))) n += 1;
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
  const doorInput = await doorsInputFor(deps, def, agg.id);
  const stage = def.workflow.stages.find((x) => x.id === agg.stage);
  // Names and states only (`staff` off): a reviewer never gets who has another domain's review or its flag, and no flag is read here.
  const domains = domainStatesFor(def, ws, doorInput, false);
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
    ...(domains.length > 0 ? { domains } : {}),
  };
}
