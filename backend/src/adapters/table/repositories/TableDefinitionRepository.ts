// `DefinitionProvider` and `DefinitionStore` over the table (ARCH ADR-1, "Definition lifecycle").
import { ConflictError } from '@intake/shared/ports/errors';
import type { Clock, DefinitionProvider, DefinitionStore, IdGenerator } from '@intake/shared/ports/index';
import type { Definition, TypeId } from '@intake/shared/definitions/types';
import type { CatalogEntry, DefinitionDraft, IsoTimestamp, PublishedVersionMeta } from '@intake/shared/ports/models';
import { TransactionCancelledError, type ItemTable, type TransactOp } from '../ItemTable.ts';
import { catalogFromItem, catalogItem, decodeBody, definitionEventItem, draftFromItem, draftItem, publishedItem, versionMetaFromItem } from '../mappers/definitions.ts';
import { keys } from '../mappers/keys.ts';

export class TableDefinitionRepository implements DefinitionProvider, DefinitionStore {
  /**
   * Published versions are immutable, so they are cached for the life of the instance. That holds only while the
   * table lives: the local reset drops it and publishes version 1 again with new text from another process, so the
   * local run turns the cache off (`cachePublished: false`). Deployed, nothing deletes a version.
   */
  private readonly cache = new Map<string, Definition>();

  constructor(
    private readonly table: ItemTable,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly options: { cachePublished?: boolean } = {},
  ) {}

  // ── DefinitionProvider ──

  async listCatalog(): Promise<CatalogEntry[]> {
    const { items } = await this.table.query({ pk: 'CATALOG', sk: { beginsWith: keys.catalogPrefix } });
    return items.map(catalogFromItem).sort((a, b) => a.order - b.order);
  }

  async getCatalogEntry(typeId: TypeId): Promise<CatalogEntry | null> {
    const item = await this.table.get(keys.catalog(typeId));
    return item ? catalogFromItem(item) : null;
  }

  async getPublished(typeId: TypeId, version?: number): Promise<Definition | null> {
    const wanted = version ?? (await this.getCatalogEntry(typeId))?.publishedVersion ?? null;
    if (wanted === null) return null;
    const cacheKey = `${typeId}@${wanted}`;
    const cached = this.options.cachePublished === false ? undefined : this.cache.get(cacheKey);
    if (cached) return cached;
    const item = await this.table.get(keys.version(typeId, wanted));
    if (!item) return null;
    const def = decodeBody(item);
    if (this.options.cachePublished !== false) this.cache.set(cacheKey, def);
    return def;
  }

  /** Newest first. */
  async listVersions(typeId: TypeId): Promise<number[]> {
    const { items } = await this.table.query({ pk: keys.definitionPk(typeId), sk: { beginsWith: keys.versionPrefix }, forward: false });
    return items.map((i) => keys.parseVersion(i.sk));
  }

  // ── DefinitionStore ──

  /**
   * `publishedVersion` is never taken from the caller: a new entry starts with none and only
   * `publish` moves it. The prefix is fixed once `firstRequestAt` is set (D-50).
   */
  async putCatalogEntry(entry: CatalogEntry, expectedVersion: number | null): Promise<CatalogEntry> {
    if (expectedVersion === null) {
      const stored: CatalogEntry = { ...entry, publishedVersion: null, version: 1 };
      await this.write([{ kind: 'put', item: catalogItem(stored), condition: { kind: 'notExists' } }], 'catalog');
      return stored;
    }
    const current = await this.table.get(keys.catalog(entry.id), { consistent: true });
    if (!current) throw new ConflictError('catalog');
    const existing = catalogFromItem(current);
    if (existing.version !== expectedVersion) throw new ConflictError('catalog', existing.version);
    if (existing.firstRequestAt !== undefined && entry.referencePrefix !== existing.referencePrefix) {
      throw new ConflictError('catalog referencePrefix', existing.version);
    }
    const stored: CatalogEntry = {
      ...entry,
      publishedVersion: existing.publishedVersion,
      ...(existing.firstRequestAt !== undefined ? { firstRequestAt: existing.firstRequestAt } : {}),
      version: expectedVersion + 1,
    };
    await this.write([{ kind: 'put', item: catalogItem(stored), condition: { kind: 'versionEquals', value: expectedVersion } }], 'catalog');
    return stored;
  }

  async getDraft(typeId: TypeId): Promise<DefinitionDraft | null> {
    const item = await this.table.get(keys.draft(typeId), { consistent: true });
    return item ? draftFromItem(item) : null;
  }

  async saveDraft(draft: DefinitionDraft, expectedRevision: number | null): Promise<DefinitionDraft> {
    const label = (await this.getCatalogEntry(draft.typeId))?.label ?? draft.typeId;
    const stored: DefinitionDraft = { ...draft, revision: (expectedRevision ?? 0) + 1 };
    await this.write(
      [
        {
          kind: 'put',
          item: draftItem(stored, label),
          condition: expectedRevision === null ? { kind: 'notExists' } : { kind: 'versionEquals', attribute: 'revision', value: expectedRevision },
        },
      ],
      'definition',
    );
    return stored;
  }

  async publish(
    typeId: TypeId,
    definition: Definition,
    expectedPublishedVersion: number | null,
    notes: string,
    publishedBy: string,
    extra: { expectedDraftRevision?: number; diffSummary?: { added: number; removed: number; changed: number } } = {},
  ): Promise<number> {
    const entryItem = await this.table.get(keys.catalog(typeId), { consistent: true });
    if (!entryItem) throw new ConflictError('catalog');
    const entry = catalogFromItem(entryItem);
    if (entry.publishedVersion !== expectedPublishedVersion) throw new ConflictError('definition', entry.publishedVersion ?? 0);

    const next = (entry.publishedVersion ?? 0) + 1;
    const published: Definition = { ...definition, version: next };
    const at = this.clock.now();
    const ops: TransactOp[] = [
      { kind: 'put', item: publishedItem(typeId, published, { publishedBy, publishedAt: at, notes, ...(extra.diffSummary ? { diffSummary: extra.diffSummary } : {}) }), condition: { kind: 'notExists' } },
      { kind: 'put', item: catalogItem({ ...entry, publishedVersion: next, version: entry.version + 1 }), condition: { kind: 'versionEquals', value: entry.version } },
      { kind: 'put', item: definitionEventItem(typeId, at, this.ids.ulid(), { action: 'publish', version: next, by: publishedBy }), condition: { kind: 'notExists' } },
    ];
    const draftItemRaw = await this.table.get(keys.draft(typeId), { consistent: true });
    if (draftItemRaw) {
      const draft = draftFromItem(draftItemRaw);
      if (extra.expectedDraftRevision !== undefined && draft.revision !== extra.expectedDraftRevision) throw new ConflictError('definition', draft.revision);
      const cleared: DefinitionDraft = { ...draft, dirty: false, basedOnVersion: next, revision: draft.revision + 1, updatedAt: at };
      ops.push({ kind: 'put', item: draftItem(cleared, entry.label), condition: { kind: 'versionEquals', attribute: 'revision', value: draft.revision } });
    }
    await this.write(ops, 'definition');
    if (this.options.cachePublished !== false) this.cache.set(`${typeId}@${next}`, published);
    return next;
  }

  /** Newest first; reads the version items' metadata only. */
  async listVersionRecords(typeId: TypeId): Promise<PublishedVersionMeta[]> {
    const { items } = await this.table.query({ pk: keys.definitionPk(typeId), sk: { beginsWith: keys.versionPrefix }, forward: false });
    return items.map(versionMetaFromItem);
  }

  /** Sets `firstRequestAt` once. Retries when a publish or edit moves the catalog row's version in between. */
  async markFirstRequest(typeId: TypeId, at: IsoTimestamp): Promise<CatalogEntry> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const raw = await this.table.get(keys.catalog(typeId), { consistent: true });
      if (!raw) throw new ConflictError('catalog');
      const entry = catalogFromItem(raw);
      if (entry.firstRequestAt !== undefined) return entry;
      const stored: CatalogEntry = { ...entry, firstRequestAt: at, version: entry.version + 1 };
      try {
        await this.write([{ kind: 'put', item: catalogItem(stored), condition: { kind: 'versionEquals', value: entry.version } }], 'catalog');
        return stored;
      } catch (error) {
        if (!(error instanceof ConflictError)) throw error;
      }
    }
    throw new ConflictError('catalog');
  }

  private async write(ops: TransactOp[], entity: string): Promise<void> {
    try {
      await this.table.transact(ops);
    } catch (error) {
      if (error instanceof TransactionCancelledError && error.reasons.includes('conditionFailed')) throw new ConflictError(entity);
      throw error;
    }
  }
}
