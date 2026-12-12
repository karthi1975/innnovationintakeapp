// Handler deps over the in-memory table: the same wiring as the local run, without Docker (tests only).
import type { AuthContext } from '@intake/shared/ports/models';
import type { LlmClient, MalwareScanner } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { createDocumentTextExtractor } from '../../src/adapters/documents/index.ts';
import type { DocumentTextExtractor } from '@intake/shared/ports/documents';
import { TableAttentionReader } from '../../src/adapters/table/repositories/TableAttentionReader.ts';
import { TableAiJobRepository } from '../../src/adapters/table/repositories/TableAiJobRepository.ts';
import { TableSuggestionRepository } from '../../src/adapters/table/repositories/TableSuggestionRepository.ts';
import { TableAttachmentRepository } from '../../src/adapters/table/repositories/TableAttachmentRepository.ts';
import { TableDoorRepository } from '../../src/adapters/table/repositories/TableDoorRepository.ts';
import { TableDefinitionRepository } from '../../src/adapters/table/repositories/TableDefinitionRepository.ts';
import { TableSubmissionRepository } from '../../src/adapters/table/repositories/TableSubmissionRepository.ts';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import type { HandlerDeps } from '../../src/http/types.ts';
import { MockAuthenticator } from '../../src/local/auth.ts';
import { InlineJobQueue } from '../../src/local/inlineJobQueue.ts';
import { runAiJob } from '../../src/usecases/ai/index.ts';
import { bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { MemoryBlobStore } from '../fakes/memoryBlobStore.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { LOCAL_ATTACHMENT_CONFIG, type AttachmentConfig } from '@intake/shared/api/attachments';
import { HeaderAuthenticator, SequenceIds, SpyLogger, SteppedClock } from './fakes.ts';

export interface TestRuntime {
  deps: HandlerDeps;
  table: ItemTable;
  logger: SpyLogger;
  definitions: TableDefinitionRepository;
  /** The in-process queue; `await queue.idle()` waits for every job that was queued. */
  queue: InlineJobQueue;
  /** The in-memory bytes behind attachments. */
  blobs: MemoryBlobStore;
}

export async function buildTestDeps(opts: { people?: Record<string, AuthContext>; bootstrap?: boolean; /** Default: a model that is not configured, like a local run with no key. */ llm?: LlmClient; aiResponseFormat?: 'json_schema' | 'json_object'; /** Default: in memory. The DynamoDB Local tests pass a real table. */ table?: ItemTable; /** Default: local (not scanned, default limits). */ attachmentConfig?: AttachmentConfig; /** Default: none. Asked to check a file when `attachmentConfig.scanning` is `'external'`. */ scanner?: MalwareScanner; /** Default: uploads on. */ attachmentsAvailable?: boolean; /** Default: the real extractor (it reads text files without any outside call). */ documentExtractor?: DocumentTextExtractor } = {}): Promise<TestRuntime> {
  const table = opts.table ?? new MemoryItemTable();
  const clock = new SteppedClock();
  const ids = new SequenceIds('H');
  const logger = new SpyLogger();
  const definitions = new TableDefinitionRepository(table, clock, ids);
  const submissions = new TableSubmissionRepository(table, definitions);
  if (opts.bootstrap !== false) await bootstrapDefinitions({ definitions, store: definitions });
  const queue = new InlineJobQueue();
  const blobs = new MemoryBlobStore();
  const notConfigured: LlmClient = {
    generate: async () => {
      throw new LlmError('not_configured');
    },
  };
  const deps: HandlerDeps = {
    authenticator: opts.people ? new HeaderAuthenticator(opts.people) : new MockAuthenticator(),
    logger,
    clock,
    ids,
    definitions,
    definitionStore: definitions,
    submissionReader: submissions,
    submissionWriter: submissions,
    attention: new TableAttentionReader(table),
    doors: new TableDoorRepository(table),
    capabilities: { scoringAvailable: true, attachmentsAvailable: opts.attachmentsAvailable ?? true, phiWarning: true },
    attachments: new TableAttachmentRepository(table),
    blobs,
    ...(opts.scanner ? { scanner: opts.scanner } : {}),
    attachmentConfig: opts.attachmentConfig ?? LOCAL_ATTACHMENT_CONFIG,
    documentExtractor: opts.documentExtractor ?? createDocumentTextExtractor(),
    aiJobs: new TableAiJobRepository(table),
    aiSuggestions: new TableSuggestionRepository(table),
    jobQueue: queue,
    llm: opts.llm ?? notConfigured,
    aiResponseFormat: opts.aiResponseFormat ?? 'json_schema',
  };
  queue.attach((message) => runAiJob(deps, message));
  return { deps, table, logger, definitions, queue, blobs };
}
