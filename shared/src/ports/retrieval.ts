// Retrieval ports (ARCH-ai-assistance §2.0, ADR-A1 to A3, A11): the index store and the embedding client.
// Index items hold terms and vectors, never request text. Chunk text appears only on document entries (published reference documents).
import type { DomainId } from '../definitions/types.ts';
import type { IsoTimestamp } from './models.ts';

/**
 * The one embedding model (ADR-A2, changed to -large by the PM's evaluation of 2026-12-15: ARCH-ai-assistance §6). No `dimensions`
 * parameter is used. tauMeaning (backend/src/retrieval/thresholds.ts) was tuned for exactly this model and size.
 */
export const EMBEDDING_MODEL = 'text-embedding-3-large';
export const EMBEDDING_DIMENSIONS = 3072;

/** Fields shared by every index entry (ADR-A11). */
export interface IndexEntryBase {
  /** Request corpus: the submission id. Document corpus: `<docId>#<nnn>`. */
  id: string;
  /** Term to count, capped at 400 terms. */
  terms: Record<string, number>;
  /** Token count of the indexed text (BM25 length). */
  length: number;
  /** sha256 of the normalised indexed text. A job embeds again only when this changed. */
  fieldsHash: string;
  /** float32 vector; absent when the entry has words only. Stored as Binary (12,288 bytes for 3,072 dimensions). */
  vector?: Float32Array;
  /** Model and size of `vector`; a vector from another model is ignored until a rebuild. */
  vectorModel?: string;
  vectorDims?: number;
  /** sha256 of the text the vector was made from. */
  vectorHash?: string;
  indexedAt: IsoTimestamp;
}

/** `SIMIDX#REQ#<typeId> / ENTRY#<submissionId>`: one per sent request. */
export interface RequestIndexEntry extends IndexEntryBase {
  reference: string;
  /** Domains with an opened, non-removed review. Used to filter before ranking; the live `readSubmission` check still decides. */
  access: { domains: DomainId[] };
  stage: string;
  submittedAt: IsoTimestamp;
  submissionVersion: number;
}

/** `SIMIDX#DOC#<corpusId> / ENTRY#<docId>#<nnn>`: one chunk of a published document (later; no source today). */
export interface DocumentChunkEntry extends IndexEntryBase {
  /** The chunk itself, kept because these are published reference documents, not request content. */
  text: string;
  docId: string;
  version: number;
  heading: string;
  effectiveDate: string;
}

export type IndexEntry = RequestIndexEntry | DocumentChunkEntry;

/** `META` of a corpus partition. */
export interface CorpusMeta {
  count: number;
  /** Raised by one on every write or delete; a search cache is keyed by it. */
  version: number;
  model: string;
}

/**
 * Index entries, one partition per corpus (`corpusKey`, e.g. `REQ#itRequest`).
 *
 * Contract: `putEntry` replaces the entry with the same id and raises `META.version` by one (creating META when absent);
 * `deleteEntry` of a missing entry succeeds and raises the version only when something was removed. `loadCorpus` returns every
 * entry, following pages past 1 MB, with the META read; `getMeta` is one read. A float32 vector round-trips exactly.
 * Errors carry no text.
 */
export interface RetrievalIndexStore<E extends IndexEntry = IndexEntry> {
  putEntry(corpusKey: string, entry: E): Promise<void>;
  deleteEntry(corpusKey: string, entryId: string): Promise<void>;
  getEntry(corpusKey: string, entryId: string): Promise<E | null>;
  getMeta(corpusKey: string): Promise<CorpusMeta | null>;
  loadCorpus(corpusKey: string): Promise<{ meta: CorpusMeta | null; entries: E[] }>;
}

export interface EmbeddingRequest {
  /** One vector comes back per text, in order. */
  texts: string[];
}

export interface EmbeddingResponse {
  vectors: Float32Array[];
  model: string;
  dimensions: number;
  usage: { inputTokens: number };
  latencyMs: number;
}

/**
 * The embeddings endpoint (HIPAA endpoint, `${OPENAI_BASE_URL}/embeddings` only).
 *
 * Contract: `embed` resolves with vectors of `EMBEDDING_DIMENSIONS`, or throws `LlmError` carrying one `AiErrorCode`
 * (`not_configured` when no key is set; `invalid_output` for a wrong dimension count). It never logs, and its errors never contain text.
 * Never called on the read path of a search.
 */
export interface EmbeddingClient {
  embed(request: EmbeddingRequest): Promise<EmbeddingResponse>;
}

/** Who a "Not similar" mark hides a pair for: the coordinator list, or one domain's list (ARCH-ai-assistance 2.0.4, 4.5). */
export type SimilarAudience = 'coordinator' | `domain:${string}`;

/** `SUB#<subjectId> / SIMNOT#<otherId>#<audience>`: "this other request is not similar to the subject", for one audience. */
export interface SimilarMark {
  otherId: string;
  byOid: string;
  at: IsoTimestamp;
  audience: SimilarAudience;
}

/**
 * "Not similar" marks. Contract: `putMark` is idempotent (a second mark by the same audience replaces the first); `deleteMark` of a
 * missing mark succeeds; `listMarks` returns every mark of one audience on one subject. Marks live in the subject request's own
 * partition, so they go with the request. They hold ids only, never text.
 */
export interface SimilarMarkStore {
  putMark(subjectId: string, mark: SimilarMark): Promise<void>;
  deleteMark(subjectId: string, otherId: string, audience: SimilarAudience): Promise<void>;
  listMarks(subjectId: string, audience: SimilarAudience): Promise<SimilarMark[]>;
}
