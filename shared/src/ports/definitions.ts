// Definition ports (ARCH "Ports and adapters": DefinitionStore / DefinitionProvider).
import type { Definition, TypeId } from '../definitions/types.ts';
import type { CatalogEntry, DefinitionDraft, IsoTimestamp, PublishedVersionMeta } from './models.ts';

/**
 * Read-only access to published definitions, safe to cache per container.
 *
 * Contract: published versions are immutable, so `getPublished(typeId, v)` may be cached forever.
 * Omitting `version` returns the catalog's current `publishedVersion`, or null when the type has
 * none. `listCatalog` returns entries ordered by `order`.
 */
export interface DefinitionProvider {
  listCatalog(): Promise<CatalogEntry[]>;
  getCatalogEntry(typeId: TypeId): Promise<CatalogEntry | null>;
  getPublished(typeId: TypeId, version?: number): Promise<Definition | null>;
  listVersions(typeId: TypeId): Promise<number[]>;
}

/**
 * Admin-side definition storage.
 *
 * Contract: `saveDraft` throws `ConflictError` unless the stored `revision` equals
 * `expectedRevision` (null means "no draft yet"). `publish` is ONE transaction: it writes
 * `V#<n+1>` with a not-exists guard, bumps the catalog `publishedVersion`, and clears the draft's
 * `dirty` flag; it throws `ConflictError` if another publish won. Published versions are never
 * updated or deleted. `putCatalogEntry` throws `ConflictError` on a stale `version`, and the
 * adapter refuses to change `referencePrefix` once `firstRequestAt` is set.
 */
export interface DefinitionStore {
  putCatalogEntry(entry: CatalogEntry, expectedVersion: number | null): Promise<CatalogEntry>;
  getDraft(typeId: TypeId): Promise<DefinitionDraft | null>;
  saveDraft(draft: DefinitionDraft, expectedRevision: number | null): Promise<DefinitionDraft>;
  /**
   * `extra.expectedDraftRevision`, when given, makes the publish fail with `ConflictError` if the draft was edited since the
   * caller read it (so a published body is never older than the draft it clears). `extra.diffSummary` is stored on the version.
   */
  publish(
    typeId: TypeId,
    definition: Definition,
    expectedPublishedVersion: number | null,
    notes: string,
    publishedBy: string,
    extra?: { expectedDraftRevision?: number; diffSummary?: { added: number; removed: number; changed: number } },
  ): Promise<number>;
  /** Published versions with who, when and why, newest first (one key-condition query; no bodies are decoded). */
  listVersionRecords(typeId: TypeId): Promise<PublishedVersionMeta[]>;
  /**
   * Marks the type as having had its first request (D-50), which fixes its code. Idempotent: it keeps the first `at`.
   * Safe against a concurrent publish or edit of the catalog row.
   */
  markFirstRequest(typeId: TypeId, at: IsoTimestamp): Promise<CatalogEntry>;
}
