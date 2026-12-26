// `SubmissionReader` and `SubmissionWriter` over the table (ARCH ADR-3). Every write is ONE
// transaction conditional on the root `version`; all index keys come from the mappers.
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiSuggestion, CommitGuards, DefinitionProvider, DomainReviewWrite, MisrouteFlagRecord, MisrouteFlagWrite, SubmissionReader, SubmissionWriter } from '@intake/shared/ports/index';
import type { DomainId, StageId, TypeId } from '@intake/shared/definitions/types';
import type {
  DomainReview,
  DomainReviewStatus,
  HistoryEvent,
  Page,
  PageRequest,
  SubmissionAggregate,
  SubmissionSummary,
} from '@intake/shared/ports/models';
import { TransactionCancelledError, type ItemTable, type TransactOp } from '../ItemTable.ts';
import { aiSuggestionItem } from '../mappers/ai.ts';
import { keys } from '../mappers/keys.ts';
import {
  domainReviewFromItem,
  domainReviewItem,
  eventFromItem,
  eventItem,
  flagFromItem,
  flagItem,
  referencePointerItem,
  rootFromItem,
  rootItem,
  summaryFromItem,
  type StageFacts,
} from '../mappers/submissions.ts';

export const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
/** Page size when a count has to read a key range (see `countHistory`, `countByStage`). */
/**
 * Cost note (QA M2): a total that cannot be a key-condition COUNT (a queue "assigned to me", the submitter's count of
 * visible history events) reads its key range in pages of at most this many items and counts the matches in memory.
 * Cost and latency grow with the range (a stage queue, one request's history), not with the answer. There is no scan
 * and no filter expression. A stored counter or a sort key that separates the audience would make both a COUNT query;
 * that is a schema change, deferred until a queue or a history is large enough to matter.
 */
export const COUNT_PAGE_SIZE = 200;

const pageSize = (page?: PageRequest): number => Math.min(Math.max(page?.limit ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);

/** The put for one flag: created with a not-exists guard, or replaced on its own version. The version is set here. */
function flagOp(write: MisrouteFlagWrite, root: SubmissionAggregate): TransactOp {
  const flag: MisrouteFlagRecord = { ...write.flag, version: (write.expectedVersion ?? 0) + 1 };
  return {
    kind: 'put',
    item: flagItem(flag, root),
    condition: write.expectedVersion === null ? { kind: 'notExists' } : { kind: 'versionEquals', value: write.expectedVersion },
  };
}

export class TableSubmissionRepository implements SubmissionReader, SubmissionWriter {
  constructor(
    private readonly table: ItemTable,
    private readonly definitions: DefinitionProvider,
  ) {}

  // ── SubmissionReader ──

  async load(id: string): Promise<SubmissionAggregate | null> {
    const { items } = await this.table.query({ pk: keys.submissionPk(id), sk: { beginsWith: keys.aggregatePrefix }, consistent: true });
    const root = items.find((i) => i.sk === keys.root(id).sk);
    if (!root) return null;
    const reviews = items.filter((i) => i !== root).map(domainReviewFromItem);
    return rootFromItem(root, reviews);
  }

  async listByUser(oid: string, page?: PageRequest): Promise<Page<SubmissionSummary>> {
    return this.summaries({ index: 'GSI1', pk: `USER#${oid}`, forward: false }, page);
  }

  async listByStage(typeId: TypeId, stage: StageId, page?: PageRequest & { newestFirst?: boolean }): Promise<Page<SubmissionSummary>> {
    return this.summaries({ index: 'GSI2', pk: keys.byStagePk(typeId, stage), forward: page?.newestFirst !== true }, page);
  }

  async listByDomain(typeId: TypeId, domain: DomainId, status: DomainReviewStatus, page?: PageRequest): Promise<Page<SubmissionSummary>> {
    return this.summaries({ index: 'GSI3', pk: keys.byDomainPk(typeId, domain, status) }, page);
  }

  async history(id: string, opts: { staff: boolean }, page?: PageRequest): Promise<Page<HistoryEvent>> {
    // No filter expressions exist, so staff-only events are dropped here; whole pages are consumed
    // so the cursor stays exact.
    const limit = pageSize(page);
    const out: HistoryEvent[] = [];
    let cursor = page?.cursor;
    for (;;) {
      const r = await this.table.query({
        pk: keys.submissionPk(id),
        sk: { beginsWith: keys.eventPrefix },
        limit: limit - out.length,
        ...(cursor ? { cursor } : {}),
      });
      for (const item of r.items) {
        const event = eventFromItem(item);
        if (opts.staff || event.visibility === 'all') out.push(event);
      }
      cursor = r.cursor;
      if (!cursor || out.length >= limit) break;
    }
    return { items: out, ...(cursor ? { cursor } : {}) };
  }

  async countByUser(oid: string): Promise<number> {
    return this.table.count({ index: 'GSI1', pk: `USER#${oid}` });
  }

  async countByStage(typeId: TypeId, stage: StageId, opts: { assigneeOid?: string } = {}): Promise<number> {
    const args = { index: 'GSI2', pk: keys.byStagePk(typeId, stage) } as const;
    if (opts.assigneeOid === undefined) return this.table.count(args);
    // The assignee is an attribute and there is no filter expression: read the stage range and count the matches.
    let total = 0;
    let cursor: string | undefined;
    do {
      const r = await this.table.query({ ...args, limit: COUNT_PAGE_SIZE, ...(cursor ? { cursor } : {}) });
      total += r.items.filter((i) => summaryFromItem(i).assigneeOid === opts.assigneeOid).length;
      cursor = r.cursor;
    } while (cursor);
    return total;
  }

  async countHistory(id: string, opts: { staff: boolean }): Promise<number> {
    const args = { pk: keys.submissionPk(id), sk: { beginsWith: keys.eventPrefix } } as const;
    if (opts.staff) return this.table.count(args);
    // Visibility is an attribute, so count the events a submitter may see by reading the history range.
    let total = 0;
    let cursor: string | undefined;
    do {
      const r = await this.table.query({ ...args, limit: COUNT_PAGE_SIZE, ...(cursor ? { cursor } : {}) });
      total += r.items.filter((i) => eventFromItem(i).visibility === 'all').length;
      cursor = r.cursor;
    } while (cursor);
    return total;
  }

  async countByDomain(typeId: TypeId, domain: DomainId, status: DomainReviewStatus): Promise<number> {
    return this.table.count({ index: 'GSI3', pk: keys.byDomainPk(typeId, domain, status) });
  }

  async findIdByReference(reference: string): Promise<string | null> {
    const item = await this.table.get(keys.referencePointer(reference));
    return item && typeof item['submissionId'] === 'string' ? item['submissionId'] : null;
  }

  async listMisrouteFlags(id: string): Promise<MisrouteFlagRecord[]> {
    const out: MisrouteFlagRecord[] = [];
    let cursor: string | undefined;
    do {
      const r = await this.table.query({ pk: keys.submissionPk(id), sk: { beginsWith: keys.flagPrefix }, ...(cursor ? { cursor } : {}) });
      out.push(...r.items.map(flagFromItem));
      cursor = r.cursor;
    } while (cursor);
    return out;
  }

  private async summaries(args: Parameters<ItemTable['query']>[0], page?: PageRequest): Promise<Page<SubmissionSummary>> {
    const r = await this.table.query({ ...args, limit: pageSize(page), ...(page?.cursor ? { cursor: page.cursor } : {}) });
    return { items: r.items.map(summaryFromItem), ...(r.cursor ? { cursor: r.cursor } : {}) };
  }

  // ── SubmissionWriter ──

  async create(aggregate: SubmissionAggregate, events: HistoryEvent[]): Promise<SubmissionAggregate> {
    const ops = await this.writeOps(aggregate, events, { kind: 'notExists' }, aggregate.reference !== undefined);
    await this.run(ops, aggregate.id, undefined);
    return aggregate;
  }

  async commit(
    aggregate: SubmissionAggregate,
    expectedVersion: number,
    events: HistoryEvent[],
    flags: MisrouteFlagWrite[] = [],
    suggestions: AiSuggestion[] = [],
    guards: CommitGuards = {},
  ): Promise<SubmissionAggregate> {
    const previous = await this.table.get(keys.root(aggregate.id), { consistent: true });
    if (!previous) throw new ConflictError('submission');
    const stored = Number(previous['version']);
    if (stored !== expectedVersion) throw new ConflictError('submission', stored);
    const next: SubmissionAggregate = { ...aggregate, version: expectedVersion + 1 };
    const gainsReference = next.reference !== undefined && previous['reference'] === undefined;
    const ops = await this.writeOps(next, events, { kind: 'versionEquals', value: expectedVersion }, gainsReference, true);
    if (guards.reference !== undefined) {
      const { typeId, year, sequence } = guards.reference;
      ops.push({ kind: 'increment', key: keys.referenceCounter(typeId, year), attribute: 'seq', by: 1, condition: { kind: 'counterEquals', attribute: 'seq', value: sequence - 1 } });
    }
    if (guards.flagCount !== undefined) ops.push({ kind: 'conditionCheck', key: keys.flagSeq(aggregate.id), condition: { kind: 'counterEquals', attribute: 'count', value: guards.flagCount } });
    for (const w of flags) ops.push(flagOp(w, next));
    for (const s of suggestions) {
      if (s.submissionId !== aggregate.id) throw new Error('suggestion belongs to another submission');
      // Only while still pending, so a decision made in the meantime fails the whole commit.
      ops.push({ kind: 'put', item: aiSuggestionItem(s), condition: { kind: 'attrEquals', attribute: 'status', value: 'pending' } });
    }
    await this.run(ops, aggregate.id, expectedVersion);
    return next;
  }

  async putFlag(submissionId: string, write: MisrouteFlagWrite, events: HistoryEvent[]): Promise<MisrouteFlagRecord> {
    for (const e of events) if (e.submissionId !== submissionId) throw new Error('history event belongs to another submission');
    const root = await this.table.get(keys.root(submissionId), { consistent: true });
    if (!root) throw new Error(`misroute flag for a request that does not exist: ${submissionId}`);
    const ops: TransactOp[] = [flagOp(write, rootFromItem(root, []))];
    // A new flag moves the counter that guards commits (see `CommitGuards`); resolving one does not.
    if (write.expectedVersion === null) ops.push({ kind: 'increment', key: keys.flagSeq(submissionId), attribute: 'count', by: 1 });
    for (const e of events) ops.push({ kind: 'put', item: eventItem(e), condition: { kind: 'notExists' } });
    try {
      await this.table.transact(ops);
    } catch (error) {
      if (!(error instanceof TransactionCancelledError) || !error.reasons.includes('conditionFailed')) throw error;
      throw new ConflictError('submission');
    }
    return { ...write.flag, version: (write.expectedVersion ?? 0) + 1 };
  }

  /**
   * `suggestions` are decided suggestions written in the same transaction, each only while it is still pending: a confirmed score and the
   * decision that confirmed it land together or not at all (a reviewer who rejected the draft a moment earlier makes this fail).
   */
  async putDomainReview(root: SubmissionAggregate, write: DomainReviewWrite, events: HistoryEvent[], suggestions: AiSuggestion[] = []): Promise<DomainReview> {
    for (const e of events) if (e.submissionId !== root.id) throw new Error('history event belongs to another submission');
    const next: DomainReview = { ...write.review, version: write.expectedVersion + 1 };
    const key = keys.domainReview(root.id, write.review.domain);
    const ops: TransactOp[] = [
      // The root must not have moved (a stage change, a closed review), but its version is NOT bumped.
      { kind: 'conditionCheck', key: keys.root(root.id), condition: { kind: 'versionEquals', value: root.version } },
      { kind: 'put', item: domainReviewItem(next, root), condition: { kind: 'versionEquals', value: write.expectedVersion } },
    ];
    for (const sg of suggestions) {
      if (sg.submissionId !== root.id) throw new Error('suggestion belongs to another submission');
      ops.push({ kind: 'put', item: aiSuggestionItem(sg), condition: { kind: 'attrEquals', attribute: 'status', value: 'pending' } });
    }
    for (const e of events) ops.push({ kind: 'put', item: eventItem(e), condition: { kind: 'notExists' } });
    try {
      await this.table.transact(ops);
    } catch (error) {
      if (!(error instanceof TransactionCancelledError) || !error.reasons.includes('conditionFailed')) throw error;
      // `reasons[i]` belongs to `ops[i]`: the suggestions come right after the root check and the review.
      if (error.reasons.slice(2, 2 + suggestions.length).includes('conditionFailed') && !error.reasons.slice(0, 2).includes('conditionFailed')) throw new ConflictError('aiSuggestion');
      const current = await this.table.get(key, { consistent: true });
      throw new ConflictError('submission', current && typeof current['version'] === 'number' ? current['version'] : undefined);
    }
    return next;
  }

  async appendEvent(submissionId: string, event: HistoryEvent): Promise<void> {
    if (event.submissionId !== submissionId) throw new Error('history event belongs to another submission');
    await this.table.transact([{ kind: 'put', item: eventItem(event), condition: { kind: 'notExists' } }]);
  }

  async nextReferenceSequence(typeId: TypeId, year: number): Promise<number> {
    return this.table.increment(keys.referenceCounter(typeId, year), 'seq', 1);
  }

  async currentReferenceSequence(typeId: TypeId, year: number): Promise<number> {
    const item = await this.table.get(keys.referenceCounter(typeId, year), { consistent: true });
    return typeof item?.['seq'] === 'number' ? item['seq'] : 0;
  }

  private async stageFacts(agg: SubmissionAggregate): Promise<StageFacts> {
    const def = await this.definitions.getPublished(agg.typeId, agg.definitionVersion);
    const stage = def?.workflow.stages.find((s) => s.id === agg.stage);
    if (!stage) throw new Error(`stage ${agg.stage} not found in ${agg.typeId} v${agg.definitionVersion}`);
    return { kind: stage.kind, owner: stage.owner };
  }

  private async writeOps(
    agg: SubmissionAggregate,
    events: HistoryEvent[],
    rootCondition: { kind: 'notExists' } | { kind: 'versionEquals'; value: number },
    writePointer: boolean,
    guardReviews = false,
  ): Promise<TransactOp[]> {
    for (const e of events) if (e.submissionId !== agg.id) throw new Error('history event belongs to another submission');
    const facts = await this.stageFacts(agg);
    const ops: TransactOp[] = [{ kind: 'put', item: rootItem(agg, facts), condition: rootCondition }];
    // Every domain review is rewritten with the root's summary so the domain queue never goes stale.
    // A review that came from `load` carries its own version: rewriting it with the root fails if a reviewer signed
    // off (or took the review) in the meantime, instead of silently undoing it.
    for (const review of agg.domainReviews as DomainReview[]) {
      const guard = guardReviews && review.version !== undefined;
      ops.push({ kind: 'put', item: domainReviewItem(review, agg), ...(guard ? { condition: { kind: 'versionEquals' as const, value: review.version as number } } : {}) });
    }
    for (const e of events) ops.push({ kind: 'put', item: eventItem(e), condition: { kind: 'notExists' } });
    if (writePointer && agg.reference !== undefined) {
      ops.push({ kind: 'put', item: referencePointerItem(agg.reference, agg.id), condition: { kind: 'notExists' } });
    }
    return ops;
  }

  private async run(ops: TransactOp[], id: string, expectedVersion: number | undefined): Promise<void> {
    try {
      await this.table.transact(ops);
    } catch (error) {
      if (!(error instanceof TransactionCancelledError) || !error.reasons.includes('conditionFailed')) throw error;
      const current = await this.table.get(keys.root(id), { consistent: true });
      const version = current ? Number(current['version']) : undefined;
      throw new ConflictError('submission', expectedVersion !== undefined && version === expectedVersion ? undefined : version);
    }
  }
}
