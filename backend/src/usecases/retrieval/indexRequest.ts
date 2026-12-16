// The index lifecycle (ARCH-ai-assistance 2.0.5, ADR-A7): queue an `indexRequest` system job, and run it.
// The job reads the request as it is now, writes the word terms, and (only when vectors are requested and the text changed)
// asks for a vector. An embedding failure leaves the words-only entry and ends the job `failed`. No history event, no text in logs.
import { createHash } from 'node:crypto';
import type { Definition } from '@intake/shared/definitions/types';
import { normalize } from '@intake/shared/engine/text/index';
import { LlmError } from '@intake/shared/ports/errors';
import type { AiJob } from '@intake/shared/ports/ai';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, type RequestIndexEntry } from '@intake/shared/ports/retrieval';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { indexText, termCounts } from '../../retrieval/indexText.ts';
import { loadSubmission } from '../submissions/access.ts';
import { LOCK_TTL_SECONDS } from '../ai/deps.ts';
import { indexedQuestionIds, requestCorpusKey, requestsCorpusOf, type IndexQueueDeps, type IndexRunDeps, type RetrievalOptions } from './deps.ts';

/** ARCH 2.0.3 / 3: 10 s per attempt, 2 retries, 750 ms back-off. The client aborts each attempt itself; this is the backstop. */
const EMBED_DEADLINE = { attemptMs: 10_000, retries: 2 } as const;
const BACKOFF_MS = 750;
export const embedBudgetMs = (): number => EMBED_DEADLINE.attemptMs * (EMBED_DEADLINE.retries + 1) + BACKOFF_MS * (2 ** EMBED_DEADLINE.retries - 1) + 1250;

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const epochSeconds = (iso: string): number => Math.floor(Date.parse(iso) / 1000);

export const stageKindOf = (def: Pick<Definition, 'workflow'>, stage: string): string | undefined => def.workflow.stages.find((s) => s.id === stage)?.kind;

/** True when the request is past the draft stage in a definition with a requests corpus. Drafts are never indexed. */
export function isIndexable(def: Definition, stage: string): boolean {
  return requestsCorpusOf(def) !== undefined && stageKindOf(def, stage) !== 'draft';
}

/**
 * Queues one index job for a sent request. Never throws and never waits for the job: Send and Save must not fail because of indexing.
 * Does nothing without retrieval wiring, without a requests corpus in the definition, or while an index job of this request holds the lock.
 */
export async function queueIndexJob(deps: IndexQueueDeps, requestedBy: string, submissionId: string, def: Definition, stage: string): Promise<void> {
  if (!deps.retrieval || !deps.aiJobs || !deps.jobQueue || !isIndexable(def, stage)) return;
  const { aiJobs, jobQueue } = deps;
  try {
    const now = deps.clock.now();
    const jobId = deps.ids.ulid();
    if (!(await aiJobs.acquireLock(submissionId, 'indexRequest', undefined, LOCK_TTL_SECONDS, epochSeconds(now), jobId))) return;
    const job: AiJob = { id: jobId, submissionId, task: 'indexRequest', status: 'queued', requestedBy, createdAt: now };
    try {
      await aiJobs.createJob(job);
      await jobQueue.enqueue({ submissionId, jobId });
    } catch {
      await aiJobs.releaseLock(submissionId, 'indexRequest', undefined, jobId);
    }
  } catch {
    /* indexing is best effort; the next edit or a rebuild fills the gap */
  }
}

/** True when saving these questions changes the indexed text of a request of this definition. */
export const touchesIndexedFields = (def: Definition, changed: readonly string[]): boolean => {
  const indexed = indexedQuestionIds(def);
  return changed.some((q) => indexed.includes(q));
};

export interface IndexOutcome {
  /** A vector was requested and stored in this run. */
  embedded: boolean;
  /** A vector was requested and the call failed: the entry holds words only. */
  embedFailed?: LlmError;
  tokensIn?: number;
  latencyMs?: number;
  termCount: number;
}

/**
 * Writes the index entry of one request from its current answers. Throws nothing for an embedding failure (see `embedFailed`);
 * the caller decides whether that fails the job. A draft or a definition without a requests corpus writes nothing.
 */
export async function writeIndexEntry(deps: IndexRunDeps, ws: WorkflowSubmission, def: Definition): Promise<IndexOutcome | 'skipped'> {
  const options = deps.retrieval;
  const corpus = requestsCorpusOf(def);
  if (!options || !corpus || !isIndexable(def, ws.stage)) return 'skipped';
  const key = requestCorpusKey(ws.typeId);
  const indexed = indexText(def, corpus, ws.answers);
  const { terms, length } = termCounts(indexed);
  const fieldsHash = sha256(normalize(indexed.text));
  const existing = await options.index.getEntry(key, ws.id);
  const now = deps.clock.now();

  // The vector of the same text and model is kept (no new call); a vector of changed text is dropped.
  const keep = existing?.vector !== undefined && existing.vectorHash === fieldsHash && existing.vectorModel === EMBEDDING_MODEL && existing.vectorDims === EMBEDDING_DIMENSIONS;
  let vector: { vector: Float32Array; vectorModel: string; vectorDims: number; vectorHash: string } | undefined = keep ? { vector: existing.vector!, vectorModel: existing.vectorModel!, vectorDims: existing.vectorDims!, vectorHash: existing.vectorHash! } : undefined;
  const outcome: IndexOutcome = { embedded: false, termCount: Object.keys(terms).length };

  if (vector === undefined && options.embed && options.embeddings && indexed.text !== '') {
    try {
      const response = await embedWithin(options, indexed.text);
      const first = response.vectors[0];
      if (!first || response.dimensions !== EMBEDDING_DIMENSIONS || first.length !== EMBEDDING_DIMENSIONS) throw new LlmError('invalid_output');
      vector = { vector: first, vectorModel: response.model, vectorDims: response.dimensions, vectorHash: fieldsHash };
      outcome.embedded = true;
      outcome.tokensIn = response.usage.inputTokens;
      outcome.latencyMs = response.latencyMs;
    } catch (error) {
      outcome.embedFailed = error instanceof LlmError ? error : new LlmError('unavailable');
    }
  }

  const entry: RequestIndexEntry = {
    id: ws.id,
    reference: ws.reference ?? '',
    terms,
    length,
    fieldsHash,
    ...(vector ?? {}),
    access: { domains: [...new Set(ws.domainReviews.map((r) => r.domain))] },
    stage: ws.stage,
    submittedAt: existing?.submittedAt ?? now,
    indexedAt: now,
    submissionVersion: ws.version,
  };
  await options.index.putEntry(key, entry);
  return outcome;
}

async function embedWithin(options: RetrievalOptions, text: string): ReturnType<NonNullable<RetrievalOptions['embeddings']>['embed']> {
  const call = options.embeddings!.embed({ texts: [text] });
  call.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new LlmError('timeout')), embedBudgetMs());
  });
  try {
    return await Promise.race([call, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The system job: index one request. Throws `LlmError` when the vector could not be made (the words-only entry is already written). */
export async function runIndexJob(deps: IndexRunDeps, job: Pick<AiJob, 'submissionId'>): Promise<{ tokensIn?: number; latencyMs?: number }> {
  const { ws, def } = await loadSubmission(deps, job.submissionId);
  const outcome = await writeIndexEntry(deps, ws, def);
  if (outcome === 'skipped') {
    if (!deps.retrieval && requestsCorpusOf(def) !== undefined) throw new LlmError('not_configured');
    return {};
  }
  if (outcome.embedFailed) throw outcome.embedFailed;
  return { ...(outcome.tokensIn !== undefined ? { tokensIn: outcome.tokensIn } : {}), ...(outcome.latencyMs !== undefined ? { latencyMs: outcome.latencyMs } : {}) };
}

/** Removes a request's entry (a delete or purge use-case will call this; none exists yet, ARCH 2.0.5). Missing entry is fine. */
export async function deleteIndexEntry(deps: Pick<IndexRunDeps, 'retrieval'>, typeId: string, submissionId: string): Promise<void> {
  await deps.retrieval?.index.deleteEntry(requestCorpusKey(typeId), submissionId);
}
