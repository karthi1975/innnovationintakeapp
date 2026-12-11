// What the AI use-cases need: ports only.
import type { AiJobStore, DoorStore, JobQueue, LlmClient, MetadataLogger, SuggestionStore } from '@intake/shared/ports/index';
import type { SubmissionDeps } from '../submissions/deps.ts';

export interface AiDeps extends SubmissionDeps {
  /** Door answers: the draft judges "already answered" on them, and an accepted draft is saved through them. */
  doors: DoorStore;
  aiJobs: AiJobStore;
  aiSuggestions: SuggestionStore;
  jobQueue: JobQueue;
  llm: LlmClient;
  logger: MetadataLogger;
  aiResponseFormat: 'json_schema' | 'json_object';
}

/** How long a job holds its lock if the worker dies without releasing it. */
export const LOCK_TTL_SECONDS = 600;
