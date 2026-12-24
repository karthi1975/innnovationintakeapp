// Items for the submission root, its domain reviews, history events and the reference pointer.
// Every index key (GSI1 byUser, GSI2 byStage, GSI3 byDomain, GSI4 activity, GSI5 attention) is
// computed here, from domain fields, on every write.
import { attention } from '@intake/shared/engine/attention/index';
import type { Role, StageId } from '@intake/shared/definitions/types';
import type { MisrouteFlagRecord } from '@intake/shared/ports/flags';
import type {
  DomainReview,
  HistoryEvent,
  SubmissionAggregate,
  SubmissionSummary,
} from '@intake/shared/ports/models';
import type { TableItem } from '../ItemTable.ts';
import { brand, type MappedItem } from './brand.ts';
import { keys } from './keys.ts';

/** What the mapper needs to know about the stage the request is in (read from its definition). */
export interface StageFacts {
  kind: 'draft' | 'active' | 'terminal';
  owner: Role | 'routedDomains';
}

/** The routing results live in `extra.routing.results`; domains whose final result is "routed". */
export function finalDomainsOf(extra: Record<string, unknown>): string[] {
  const routing = extra['routing'];
  if (typeof routing !== 'object' || routing === null) return [];
  const results = (routing as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((r: unknown) => {
    if (typeof r !== 'object' || r === null) return [];
    const { domain, final } = r as { domain?: unknown; final?: unknown };
    return final === true && typeof domain === 'string' ? [domain] : [];
  });
}

export function summaryOf(agg: SubmissionAggregate): SubmissionSummary {
  return {
    id: agg.id,
    typeId: agg.typeId,
    ...(agg.reference !== undefined ? { reference: agg.reference } : {}),
    title: agg.title,
    stage: agg.stage,
    submitterName: agg.submitter.name,
    ...(agg.assignee ? { assigneeName: agg.assignee.name, assigneeOid: agg.assignee.oid } : {}),
    updatedAt: agg.updatedAt,
    stageEnteredAt: agg.stageEnteredAt,
    finalDomains: finalDomainsOf(agg.extra),
    definitionVersion: agg.definitionVersion,
    version: agg.version,
  };
}

/** The summary attributes, in the form every GSI projects them. */
function summaryAttributes(s: SubmissionSummary): TableItem {
  const { version, ...rest } = s;
  return { ...rest, submissionVersion: version } as unknown as TableItem;
}

export function summaryFromItem(item: TableItem): SubmissionSummary {
  const s = item as Record<string, unknown>;
  return {
    id: String(s['id']),
    typeId: String(s['typeId']),
    ...(typeof s['reference'] === 'string' ? { reference: s['reference'] } : {}),
    title: String(s['title']),
    stage: String(s['stage']),
    submitterName: String(s['submitterName']),
    ...(typeof s['assigneeName'] === 'string' ? { assigneeName: s['assigneeName'] } : {}),
    ...(typeof s['assigneeOid'] === 'string' ? { assigneeOid: s['assigneeOid'] } : {}),
    updatedAt: String(s['updatedAt']),
    stageEnteredAt: String(s['stageEnteredAt']),
    finalDomains: Array.isArray(s['finalDomains']) ? (s['finalDomains'] as string[]) : [],
    definitionVersion: Number(s['definitionVersion']),
    // Root items also carry the version under `version`; review and flag items only under `submissionVersion`.
    version: Number(s['submissionVersion'] ?? s['version'] ?? 0),
  };
}

// ── root ──

/** How many kept checks (`extra.routing.checkKept`) the coordinator has not dismissed. */
export function openKeptChecksOf(extra: Record<string, unknown>): number {
  const routing = extra['routing'];
  if (typeof routing !== 'object' || routing === null) return 0;
  const kept = (routing as { checkKept?: unknown }).checkKept;
  if (!Array.isArray(kept)) return 0;
  return kept.filter((k: unknown) => typeof k === 'object' && k !== null && (k as { dismissedAt?: unknown }).dismissedAt === undefined).length;
}

export function rootItem(agg: SubmissionAggregate, stage: StageFacts): MappedItem<'submissionRoot'> {
  const own = attention({
    kind: 'submission',
    stageKind: stage.kind,
    stageOwner: stage.owner,
    ownerOid: agg.submitter.oid,
    assigneeOid: agg.assignee?.oid,
    decisionSeen: typeof agg.extra['decisionSeenAt'] === 'string',
  });
  // A request waiting on nobody's root (it is with the domains) still waits on the coordinator when the requester kept a check.
  const attn = own ?? attention({ kind: 'checkKept', stageKind: stage.kind, open: openKeptChecksOf(agg.extra) });
  return brand(
    'submissionRoot',
    {
      ...keys.root(agg.id),
      ...summaryAttributes(summaryOf(agg)),
      previousStage: agg.previousStage,
      submitter: agg.submitter,
      assignee: agg.assignee,
      answers: agg.answers,
      extra: agg.extra,
      version: agg.version,
      createdAt: agg.createdAt,
    },
    {
      gsi1: keys.byUser(agg.submitter.oid, agg.updatedAt, agg.id),
      gsi2: keys.byStage(agg.typeId, agg.stage, agg.stageEnteredAt, agg.id),
      gsi5: attn ? keys.attention(attn.target, agg.stageEnteredAt, agg.id) : null,
    },
  );
}

export function rootFromItem(item: TableItem, domainReviews: DomainReview[]): SubmissionAggregate {
  const s = item as Record<string, unknown>;
  const summary = summaryFromItem(item);
  const assignee = s['assignee'] as SubmissionAggregate['assignee'] | undefined;
  return {
    id: summary.id,
    typeId: summary.typeId,
    definitionVersion: summary.definitionVersion,
    ...(summary.reference !== undefined ? { reference: summary.reference } : {}),
    stage: summary.stage,
    ...(typeof s['previousStage'] === 'string' ? { previousStage: s['previousStage'] as StageId } : {}),
    stageEnteredAt: summary.stageEnteredAt,
    submitter: s['submitter'] as SubmissionAggregate['submitter'],
    ...(assignee ? { assignee } : {}),
    title: summary.title,
    answers: (s['answers'] ?? {}) as SubmissionAggregate['answers'],
    extra: (s['extra'] ?? {}) as Record<string, unknown>,
    domainReviews,
    version: Number(s['version']),
    createdAt: String(s['createdAt']),
    updatedAt: summary.updatedAt,
  };
}

// ── domain review ──

/**
 * A review closed because its domain left the routing (a resolved misroute flag) is no longer anyone's work: it
 * moves to the `closed` queue key and leaves the attention index, instead of staying under `awaiting`. A review
 * closed by the decision stays under its own status (the reviewer's "signed off" list), since its domain is routed.
 */
export function isRemovedReview(review: DomainReview, root: Pick<SubmissionAggregate, 'extra'>): boolean {
  const closedAt = (review as { closedAt?: unknown }).closedAt;
  const routed = finalDomainsOf(root.extra).includes(review.domain);
  if (typeof closedAt === 'string') return !routed;
  // An open review of a domain the stored routing does not include is an orphan (an older send dropped the domain without closing it).
  return hasRoutingResults(root.extra) && !routed;
}

function hasRoutingResults(extra: Record<string, unknown>): boolean {
  const routing = extra['routing'];
  return typeof routing === 'object' && routing !== null && Array.isArray((routing as { results?: unknown }).results);
}

export function domainReviewItem(review: DomainReview, root: SubmissionAggregate): MappedItem<'domainReview'> {
  const removed = isRemovedReview(review, root);
  const closed = typeof (review as { closedAt?: unknown }).closedAt === 'string';
  const attn = closed || removed
    ? null
    : attention({
        kind: 'domainReview',
        domain: review.domain,
        domainLabel: review.domain,
        status: review.status,
        assigneeOid: review.assignee?.oid,
      });
  const { version, ...stored } = review;
  return brand(
    'domainReview',
    {
      ...keys.domainReview(root.id, review.domain),
      ...summaryAttributes(summaryOf(root)),
      domain: review.domain,
      status: removed ? 'closed' : review.status,
      openedAt: review.openedAt,
      // The review's own counter, a plain attribute so a write can be conditional on it.
      version: version ?? 0,
      review: stored,
    },
    {
      gsi3: keys.byDomain(root.typeId, review.domain, removed ? 'closed' : review.status, review.openedAt, root.id),
      gsi5: attn ? keys.attention(attn.target, review.openedAt, root.id) : null,
    },
  );
}

export const domainReviewFromItem = (item: TableItem): DomainReview => ({ ...(item['review'] as DomainReview), ...(typeof item['version'] === 'number' ? { version: item['version'] } : {}) });

// ── history event ──

export function eventItem(event: HistoryEvent): MappedItem<'historyEvent'> {
  return brand(
    'historyEvent',
    { ...keys.event(event.submissionId, event.at, event.id), id: event.id, typeId: event.typeId, at: event.at, visibility: event.visibility, event },
    { gsi4: keys.activity(event.typeId, event.at, event.id) },
  );
}

export const eventFromItem = (item: TableItem): HistoryEvent => item['event'] as HistoryEvent;

// ── reference pointer ──

export function referencePointerItem(reference: string, submissionId: string): MappedItem<'referencePointer'> {
  return brand('referencePointer', { ...keys.referencePointer(reference), reference, submissionId }, {});
}

// ── misroute flag ──

/**
 * A flag is a child of the request. While open it waits on the request's assignee, else on the BA role
 * (ARCH "Attention list"); once resolved it leaves the attention index.
 */
export function flagItem(flag: MisrouteFlagRecord, root: SubmissionAggregate): MappedItem<'misrouteFlag'> {
  const attn = attention({ kind: 'misrouteFlag', status: flag.status, domainLabel: flag.domain, assigneeOid: root.assignee?.oid });
  return brand(
    'misrouteFlag',
    { ...keys.flag(root.id, flag.id), ...summaryAttributes(summaryOf(root)), domain: flag.domain, status: flag.status, version: flag.version, flag },
    { gsi5: attn ? keys.attention(attn.target, flag.at, root.id) : null },
  );
}

export const flagFromItem = (item: TableItem): MisrouteFlagRecord => ({ ...(item['flag'] as MisrouteFlagRecord), version: Number(item['version']) });
