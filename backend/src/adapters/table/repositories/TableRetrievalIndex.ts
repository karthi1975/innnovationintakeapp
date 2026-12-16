// `RetrievalIndexStore` over the table (ARCH-ai-assistance 2.0.4, 4.5). One partition per corpus: a `META` item
// (count, version, model) and one `ENTRY#<id>` item per entry. An entry and its META are written in one transaction,
// guarded by the META version that was read, so `count` and `version` stay exact under concurrent writers.
import { ConflictError } from '@intake/shared/ports/errors';
import { EMBEDDING_MODEL, type CorpusMeta, type IndexEntry, type RetrievalIndexStore, type SimilarAudience, type SimilarMark, type SimilarMarkStore } from '@intake/shared/ports/retrieval';
import { TransactionCancelledError, type Condition, type ItemTable, type TableItem } from '../ItemTable.ts';
import { entryFromItem, entryItem, markFromItem, markItem, metaFromItem, metaItem } from '../mappers/retrieval.ts';
import { keys } from '../mappers/keys.ts';

/** Entries are about 9 KB, so 50 per page stays well under the 1 MB limit of one query. */
export const INDEX_PAGE_SIZE = 50;
const MAX_ATTEMPTS = 6;

export class TableRetrievalIndex<E extends IndexEntry = IndexEntry> implements RetrievalIndexStore<E>, SimilarMarkStore {
  constructor(
    private readonly table: ItemTable,
    private readonly pageSize: number = INDEX_PAGE_SIZE,
  ) {}

  private async readMeta(corpusKey: string): Promise<TableItem | null> {
    return this.table.get(keys.simIndexMeta(corpusKey), { consistent: true });
  }

  /** Runs `attempt` with the META read now; retries when another writer changed META in between. */
  private async withMeta(corpusKey: string, attempt: (meta: CorpusMeta | null, guard: Condition) => Promise<void>): Promise<void> {
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
      const item = await this.readMeta(corpusKey);
      const meta = item ? metaFromItem(item) : null;
      const guard: Condition = meta ? { kind: 'versionEquals', value: meta.version } : { kind: 'notExists' };
      try {
        await attempt(meta, guard);
        return;
      } catch (error) {
        if (error instanceof TransactionCancelledError) continue;
        throw error;
      }
    }
    throw new ConflictError('retrievalIndex');
  }

  async putEntry(corpusKey: string, entry: E): Promise<void> {
    await this.withMeta(corpusKey, async (meta, guard) => {
      const existing = await this.table.get(keys.simIndexEntry(corpusKey, entry.id), { consistent: true });
      const next: CorpusMeta = {
        count: (meta?.count ?? 0) + (existing ? 0 : 1),
        version: (meta?.version ?? 0) + 1,
        model: entry.vectorModel ?? meta?.model ?? EMBEDDING_MODEL,
      };
      await this.table.transact([
        { kind: 'put', item: metaItem(corpusKey, next), condition: guard },
        { kind: 'put', item: entryItem(corpusKey, entry) },
      ]);
    });
  }

  async deleteEntry(corpusKey: string, entryId: string): Promise<void> {
    await this.withMeta(corpusKey, async (meta, guard) => {
      const existing = await this.table.get(keys.simIndexEntry(corpusKey, entryId), { consistent: true });
      if (!existing || !meta) return;
      const next: CorpusMeta = { count: Math.max(0, meta.count - 1), version: meta.version + 1, model: meta.model };
      await this.table.transact([
        { kind: 'put', item: metaItem(corpusKey, next), condition: guard },
        { kind: 'delete', key: keys.simIndexEntry(corpusKey, entryId) },
      ]);
    });
  }

  async getEntry(corpusKey: string, entryId: string): Promise<E | null> {
    const item = await this.table.get(keys.simIndexEntry(corpusKey, entryId), { consistent: true });
    return item ? (entryFromItem(item) as E) : null;
  }

  async getMeta(corpusKey: string): Promise<CorpusMeta | null> {
    const item = await this.readMeta(corpusKey);
    return item ? metaFromItem(item) : null;
  }

  async loadCorpus(corpusKey: string): Promise<{ meta: CorpusMeta | null; entries: E[] }> {
    const meta = await this.getMeta(corpusKey);
    const entries: E[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.table.query({
        pk: keys.simIndexPk(corpusKey),
        sk: { beginsWith: keys.simIndexEntryPrefix },
        limit: this.pageSize,
        consistent: true,
        ...(cursor ? { cursor } : {}),
      });
      for (const item of page.items) entries.push(entryFromItem(item) as E);
      cursor = page.cursor;
    } while (cursor);
    return { meta, entries };
  }

  async putMark(subjectId: string, mark: SimilarMark): Promise<void> {
    await this.table.transact([{ kind: 'put', item: markItem(subjectId, mark) }]);
  }

  async deleteMark(subjectId: string, otherId: string, audience: SimilarAudience): Promise<void> {
    await this.table.transact([{ kind: 'delete', key: keys.simMark(subjectId, otherId, audience) }]);
  }

  async listMarks(subjectId: string, audience: SimilarAudience): Promise<SimilarMark[]> {
    const marks: SimilarMark[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.table.query({ pk: keys.submissionPk(subjectId), sk: { beginsWith: keys.simMarkPrefix }, consistent: true, ...(cursor ? { cursor } : {}) });
      for (const item of page.items) {
        const mark = markFromItem(item);
        if (mark.audience === audience) marks.push(mark);
      }
      cursor = page.cursor;
    } while (cursor);
    return marks;
  }
}
