// Items for the catalog, definition drafts, published versions and definition events (ADR-1).
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { attention } from '@intake/shared/engine/attention/index';
import type { Definition, TypeId } from '@intake/shared/definitions/types';
import type { CatalogEntry, DefinitionDraft, PublishedVersionMeta } from '@intake/shared/ports/models';
import type { TableItem } from '../ItemTable.ts';
import { brand, type MappedItem } from './brand.ts';
import { keys } from './keys.ts';

/** A body above this many characters is stored gzip + base64 (ARCH data model). */
export const BODY_COMPRESS_OVER = 300_000;

export function encodeBody(body: Definition): { body: string; bodyEncoding: 'json' | 'gzip+base64' } {
  const json = JSON.stringify(body);
  if (json.length <= BODY_COMPRESS_OVER) return { body: json, bodyEncoding: 'json' };
  return { body: gzipSync(json).toString('base64'), bodyEncoding: 'gzip+base64' };
}

export function decodeBody(item: TableItem): Definition {
  const raw = String(item['body']);
  const json = item['bodyEncoding'] === 'gzip+base64' ? gunzipSync(Buffer.from(raw, 'base64')).toString('utf8') : raw;
  return JSON.parse(json) as Definition;
}

export const definitionHash = (body: Definition): string => createHash('sha256').update(JSON.stringify(body)).digest('hex');

// ── catalog ──

/** `publishedVersion` is stored as 0 for "none" so a publish can guard on it with a number. */
export function catalogItem(entry: CatalogEntry): MappedItem<'catalog'> {
  return brand(
    'catalog',
    {
      ...keys.catalog(entry.id),
      id: entry.id,
      label: entry.label,
      description: entry.description,
      referencePrefix: entry.referencePrefix,
      order: entry.order,
      publishedVersion: entry.publishedVersion ?? 0,
      ...(entry.firstRequestAt !== undefined ? { firstRequestAt: entry.firstRequestAt } : {}),
      version: entry.version,
    },
    {},
  );
}

export function catalogFromItem(item: TableItem): CatalogEntry {
  const published = Number(item['publishedVersion']);
  return {
    id: String(item['id']),
    label: String(item['label']),
    description: String(item['description']),
    referencePrefix: String(item['referencePrefix']),
    order: Number(item['order']),
    publishedVersion: published > 0 ? published : null,
    ...(typeof item['firstRequestAt'] === 'string' ? { firstRequestAt: item['firstRequestAt'] } : {}),
    version: Number(item['version']),
  };
}

// ── draft ──

export function draftItem(draft: DefinitionDraft, typeLabel: string): MappedItem<'definitionDraft'> {
  const attn = attention({ kind: 'definitionDraft', dirty: draft.dirty, typeLabel });
  return brand(
    'definitionDraft',
    {
      ...keys.draft(draft.typeId),
      typeId: draft.typeId,
      title: `Unpublished changes to ${typeLabel}`,
      ...encodeBody(draft.body),
      basedOnVersion: draft.basedOnVersion,
      revision: draft.revision,
      dirty: draft.dirty,
      updatedBy: draft.updatedBy,
      updatedAt: draft.updatedAt,
      ...(draft.entityRevs !== undefined ? { entityRevs: draft.entityRevs } : {}),
      ...(draft.start !== undefined ? { start: draft.start } : {}),
    },
    { gsi5: attn ? keys.attention(attn.target, draft.updatedAt, draft.typeId) : null },
  );
}

export function draftFromItem(item: TableItem): DefinitionDraft {
  return {
    typeId: String(item['typeId']),
    body: decodeBody(item),
    basedOnVersion: typeof item['basedOnVersion'] === 'number' ? item['basedOnVersion'] : null,
    revision: Number(item['revision']),
    dirty: item['dirty'] === true,
    updatedBy: String(item['updatedBy']),
    updatedAt: String(item['updatedAt']),
    ...(typeof item['entityRevs'] === 'object' && item['entityRevs'] !== null ? { entityRevs: item['entityRevs'] as NonNullable<DefinitionDraft['entityRevs']> } : {}),
    ...(typeof item['start'] === 'object' && item['start'] !== null ? { start: item['start'] as NonNullable<DefinitionDraft['start']> } : {}),
  };
}

// ── published version and event ──

export interface PublishedMeta {
  publishedBy: string;
  publishedAt: string;
  notes: string;
  diffSummary?: { added: number; removed: number; changed: number };
}

export function versionMetaFromItem(item: TableItem): PublishedVersionMeta {
  const summary = item['diffSummary'];
  const s = typeof summary === 'object' && summary !== null ? (summary as Record<string, unknown>) : undefined;
  return {
    version: Number(item['version']),
    publishedBy: String(item['publishedBy']),
    publishedAt: String(item['publishedAt']),
    notes: typeof item['notes'] === 'string' ? item['notes'] : '',
    ...(s ? { diffSummary: { added: Number(s['added']), removed: Number(s['removed']), changed: Number(s['changed']) } } : {}),
  };
}

export function publishedItem(typeId: TypeId, definition: Definition, meta: PublishedMeta): MappedItem<'publishedDefinition'> {
  return brand(
    'publishedDefinition',
    {
      ...keys.version(typeId, definition.version),
      typeId,
      version: definition.version,
      ...encodeBody(definition),
      hash: definitionHash(definition),
      ...meta,
    },
    {},
  );
}

export function definitionEventItem(typeId: TypeId, at: string, ulid: string, detail: { action: string; version: number; by: string }): MappedItem<'definitionEvent'> {
  return brand('definitionEvent', { ...keys.definitionEvent(typeId, at, ulid), typeId, at, ...detail }, {});
}
