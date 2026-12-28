// Version history (ARCH "History"): newest first with who, when, why and what changed. Versions are immutable.
import type { VersionDetailResponse, VersionsResponse, VersionSummary } from '@intake/shared/api/admin';
import { diffDefinitions } from '@intake/shared/engine/diff/diff';
import type { AuthContext, PublishedVersionMeta } from '@intake/shared/ports/models';
import { notFound } from '../../http/domainError.ts';
import { OLD_SEED_NOTES, SEED_ACTOR, SEED_NOTES } from './bootstrap.ts';
import type { AdminDeps } from './deps.ts';
import { requireAdmin, requireType } from './shared.ts';

const summary = (meta: PublishedVersionMeta, latest: number): VersionSummary => ({
  version: meta.version,
  publishedBy: meta.publishedBy,
  publishedAt: meta.publishedAt,
  notes: meta.publishedBy === SEED_ACTOR && meta.notes === OLD_SEED_NOTES ? SEED_NOTES : meta.notes,
  ...(meta.diffSummary ? { diffCounts: meta.diffSummary } : {}),
  isLatest: meta.version === latest,
});

export async function listVersions(deps: AdminDeps, actor: AuthContext, typeId: string): Promise<VersionsResponse> {
  requireAdmin(actor);
  await requireType(deps, typeId);
  const records = await deps.definitionStore.listVersionRecords(typeId);
  const latest = Math.max(0, ...records.map((r) => r.version));
  return { typeId, items: records.map((r) => summary(r, latest)) };
}

export async function getVersion(deps: AdminDeps, actor: AuthContext, typeId: string, version: number): Promise<VersionDetailResponse> {
  requireAdmin(actor);
  await requireType(deps, typeId);
  const records = await deps.definitionStore.listVersionRecords(typeId);
  const meta = records.find((r) => r.version === version);
  const definition = meta ? await deps.definitions.getPublished(typeId, version) : null;
  if (!meta || !definition) throw notFound('That version of the request type was not found.');
  const previous = version > 1 ? await deps.definitions.getPublished(typeId, version - 1) : null;
  const latest = Math.max(...records.map((r) => r.version));
  return { ...summary(meta, latest), typeId, definition, diff: previous ? diffDefinitions(previous, definition) : null };
}
