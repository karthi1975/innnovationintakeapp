// What the AI use-cases need: ports only.
import type { AiJobStore, JobQueue, LlmClient, MetadataLogger, SuggestionStore } from '@intake/shared/ports/index';
import type { SubmissionDeps } from '../submissions/deps.ts';

export interface AiDeps extends SubmissionDeps {
  aiJobs: AiJobStore;
  aiSuggestions: SuggestionStore;
  jobQueue: JobQueue;
  llm: LlmClient;
  logger: MetadataLogger;
  aiResponseFormat: 'json_schema' | 'json_object';
}

/** How long a job holds its lock if the worker dies without releasing it. */
export const LOCK_TTL_SECONDS = 600;
