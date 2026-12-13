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
import { TableSponsorRepository } from '../../src/adapters/table/repositories/TableSponsorRepository.ts';
import { TableSettingsRepository } from '../../src/adapters/table/repositories/TableSettingsRepository.ts';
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

/** The one approved sponsor a test world holds by default (made up), so round 1 answers can be complete and sendable. */
export const TEST_SPONSOR = { id: 'sp-pat-example', name: 'Pat Example', email: 'pat.example@example.org', department: 'Example Department', title: 'Example Title' } as const;
/** The answer a request holds after `TEST_SPONSOR` was chosen from the list: the snapshot the server stores. */
export const TEST_SPONSOR_ANSWER = { sponsorId: TEST_SPONSOR.id, displayName: TEST_SPONSOR.name, mail: TEST_SPONSOR.email, title: TEST_SPONSOR.title, department: TEST_SPONSOR.department } as const;

export async function buildTestDeps(opts: { /** Default: true when the definitions are bootstrapped, false when the test seeds them itself (the seed brings its own sponsors). */ testSponsor?: boolean; people?: Record<string, AuthContext>; bootstrap?: boolean; /** Default: a model that is not configured, like a local run with no key. */ llm?: LlmClient; aiResponseFormat?: 'json_schema' | 'json_object'; /** Default: in memory. The DynamoDB Local tests pass a real table. */ table?: ItemTable; /** Default: local (not scanned, default limits). */ attachmentConfig?: AttachmentConfig; /** Default: none. Asked to check a file when `attachmentConfig.scanning` is `'external'`. */ scanner?: MalwareScanner; /** Default: uploads on. */ attachmentsAvailable?: boolean; /** Default: the real extractor (it reads text files without any outside call). */ documentExtractor?: DocumentTextExtractor } = {}): Promise<TestRuntime> {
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
    sponsors: new TableSponsorRepository(table, ids),
    settings: new TableSettingsRepository(table),
  };
  if (opts.testSponsor ?? opts.bootstrap !== false) {
    await deps.sponsors.create({ id: TEST_SPONSOR.id, name: TEST_SPONSOR.name, email: TEST_SPONSOR.email, department: TEST_SPONSOR.department, title: TEST_SPONSOR.title, active: true }, { oid: 'oid-test-admin', name: 'Test Admin' }, '2026-01-01T00:00:00.000Z');
  }
  queue.attach((message) => runAiJob(deps, message));
  return { deps, table, logger, definitions, queue, blobs };
}
