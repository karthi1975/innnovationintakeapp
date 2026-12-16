// What the index lifecycle needs (ARCH-ai-assistance 2.0.5, ADR-A7): ports only.
import type { Definition, RetrievalCorpusConfig } from '@intake/shared/definitions/types';
import type { AiJobStore, EmbeddingClient, JobQueue, MetadataLogger, RequestIndexEntry, RetrievalIndexStore } from '@intake/shared/ports/index';
import type { SubmissionDeps } from '../submissions/deps.ts';

/** The retrieval wiring of a composition root. Absent: nothing is indexed and nothing is queued. */
export interface RetrievalOptions {
  index: RetrievalIndexStore<RequestIndexEntry>;
  /** Used only when `embed` is true. Never called on a read path. */
  embeddings?: EmbeddingClient;
  /** Whether vectors are requested. False (the default of a composition root until `LOCAL_ITR_EMBED` exists): words-only entries, no embedding call. */
  embed: boolean;
}

/** The optional parts a use-case that only queues an index job may find on its deps (HandlerDeps has them all). */
export interface IndexQueueParts {
  aiJobs?: AiJobStore;
  jobQueue?: JobQueue;
  retrieval?: RetrievalOptions;
}

export type IndexQueueDeps = SubmissionDeps & IndexQueueParts;

/** What running an index job needs. */
export type IndexRunDeps = SubmissionDeps & { retrieval?: RetrievalOptions; logger?: MetadataLogger };

/** `SIMIDX#<corpusKey>` partition of a type's request corpus (ARCH 2.0.4: `REQ#<typeId>`). */
export const requestCorpusKey = (typeId: string): string => `REQ#${typeId}`;

/** The definition's requests corpus. One request corpus per type: the entry key is per type (2.0.4), so the first one is used. */
export const requestsCorpusOf = (def: Pick<Definition, 'retrieval'>): RetrievalCorpusConfig | undefined => def.retrieval?.corpora.find((c) => c.kind === 'requests');

/** The questions whose answers are indexed. */
export const indexedQuestionIds = (def: Pick<Definition, 'retrieval'>): readonly string[] => requestsCorpusOf(def)?.questionIds ?? [];
