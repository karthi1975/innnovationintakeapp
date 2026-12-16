// Retrieval index items (ARCH-ai-assistance 2.0.4, 4.5): `SIMIDX#<corpusKey>` / `META` and `ENTRY#<id>`. Fields are copied
// one by one, so nothing outside the entry types (and never request text) can reach an item. The float32 vector is stored as
// its raw bytes in base64 (6,144 bytes, 8,192 characters), which round-trips bit-exact on the in-memory table and on DynamoDB.
import type { CorpusMeta, DocumentChunkEntry, IndexEntry, IndexEntryBase, RequestIndexEntry, SimilarAudience, SimilarMark } from '@intake/shared/ports/retrieval';
import type { TableItem } from '../ItemTable.ts';
import { keys } from './keys.ts';

export function encodeVector(vector: Float32Array): string {
  return Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength).toString('base64');
}

export function decodeVector(encoded: string): Float32Array {
  const bytes = Buffer.from(encoded, 'base64');
  const copy = new ArrayBuffer(bytes.length - (bytes.length % 4));
  new Uint8Array(copy).set(bytes.subarray(0, copy.byteLength));
  return new Float32Array(copy);
}

export function metaItem(corpusKey: string, meta: CorpusMeta): TableItem {
  return { ...keys.simIndexMeta(corpusKey), entity: 'simIndexMeta', count: meta.count, version: meta.version, model: meta.model };
}

export function metaFromItem(item: TableItem): CorpusMeta {
  return { count: item['count'] as number, version: item['version'] as number, model: item['model'] as string };
}

export function entryItem(corpusKey: string, entry: IndexEntry): TableItem {
  const base: Record<string, unknown> = {
    id: entry.id,
    terms: { ...entry.terms },
    length: entry.length,
    fieldsHash: entry.fieldsHash,
    indexedAt: entry.indexedAt,
  };
  if (entry.vector !== undefined) base['vector'] = encodeVector(entry.vector);
  if (entry.vectorModel !== undefined) base['vectorModel'] = entry.vectorModel;
  if (entry.vectorDims !== undefined) base['vectorDims'] = entry.vectorDims;
  if (entry.vectorHash !== undefined) base['vectorHash'] = entry.vectorHash;
  const key = keys.simIndexEntry(corpusKey, entry.id);
  if ('docId' in entry) {
    return { ...key, entity: 'simIndexDoc', ...base, text: entry.text, docId: entry.docId, version: entry.version, heading: entry.heading, effectiveDate: entry.effectiveDate };
  }
  return {
    ...key,
    entity: 'simIndexReq',
    ...base,
    reference: entry.reference,
    access: { domains: [...entry.access.domains] },
    stage: entry.stage,
    submittedAt: entry.submittedAt,
    submissionVersion: entry.submissionVersion,
  };
}

export function entryFromItem(item: TableItem): IndexEntry {
  const base: IndexEntryBase = {
    id: item['id'] as string,
    terms: { ...(item['terms'] as Record<string, number>) },
    length: item['length'] as number,
    fieldsHash: item['fieldsHash'] as string,
    indexedAt: item['indexedAt'] as string,
  };
  if (typeof item['vector'] === 'string') base.vector = decodeVector(item['vector']);
  if (typeof item['vectorModel'] === 'string') base.vectorModel = item['vectorModel'];
  if (typeof item['vectorDims'] === 'number') base.vectorDims = item['vectorDims'];
  if (typeof item['vectorHash'] === 'string') base.vectorHash = item['vectorHash'];
  if (item['entity'] === 'simIndexDoc') {
    const doc: DocumentChunkEntry = {
      ...base,
      text: item['text'] as string,
      docId: item['docId'] as string,
      version: item['version'] as number,
      heading: item['heading'] as string,
      effectiveDate: item['effectiveDate'] as string,
    };
    return doc;
  }
  const req: RequestIndexEntry = {
    ...base,
    reference: item['reference'] as string,
    access: { domains: [...((item['access'] as { domains: RequestIndexEntry['access']['domains'] }).domains)] },
    stage: item['stage'] as string,
    submittedAt: item['submittedAt'] as string,
    submissionVersion: item['submissionVersion'] as number,
  };
  return req;
}

export function markItem(subjectId: string, mark: SimilarMark): TableItem {
  return { ...keys.simMark(subjectId, mark.otherId, mark.audience), entity: 'simMark', otherId: mark.otherId, byOid: mark.byOid, at: mark.at, audience: mark.audience };
}

export function markFromItem(item: TableItem): SimilarMark {
  return { otherId: item['otherId'] as string, byOid: item['byOid'] as string, at: item['at'] as string, audience: item['audience'] as SimilarAudience };
}
