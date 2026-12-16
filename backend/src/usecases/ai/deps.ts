// What the AI use-cases need: ports only.
import type { Capabilities } from '@intake/shared/api/me';
import type { AttachmentConfig } from '@intake/shared/api/attachments';
import type { DocumentTextExtractor } from '@intake/shared/ports/documents';
import type { AiJobStore, AttachmentStore, BlobStore, DoorStore, JobQueue, LlmClient, MetadataLogger, SuggestionStore } from '@intake/shared/ports/index';
import type { SponsorStore } from '@intake/shared/ports/sponsors';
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
  /** `scoringAvailable` is false in a deployed stage: a SAMPLE rubric never scores there (D-5). */
  capabilities: Pick<Capabilities, 'scoringAvailable' | 'attachmentsAvailable' | 'sponsorDirectoryForTesting'>;
  /** Only the domainScore task reads files (D-59), and only through these. */
  attachments: AttachmentStore;
  blobs: BlobStore;
  attachmentConfig: AttachmentConfig;
  /** Absent: every listed file is reported as not read and the score is drafted from the answers. */
  documentExtractor?: DocumentTextExtractor;
  /** The second configured model (OPENAI_ALTERNATE_MODEL): what a task's `modelSetting: 'alternate'` names. Absent = none configured. */
  alternateModel?: string;
  /** The approved-sponsor list: the rule on accepting a suggestion and the name matching in prefill. */
  sponsors: SponsorStore;
}

/** How long a job holds its lock if the worker dies without releasing it. */
export const LOCK_TTL_SECONDS = 600;
