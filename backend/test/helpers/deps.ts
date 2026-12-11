// Handler deps over the in-memory table: the same wiring as the local run, without Docker (tests only).
import type { AuthContext } from '@intake/shared/ports/models';
import type { LlmClient } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { TableAttentionReader } from '../../src/adapters/table/repositories/TableAttentionReader.ts';
import { TableAiJobRepository } from '../../src/adapters/table/repositories/TableAiJobRepository.ts';
import { TableSuggestionRepository } from '../../src/adapters/table/repositories/TableSuggestionRepository.ts';
import { TableDoorRepository } from '../../src/adapters/table/repositories/TableDoorRepository.ts';
import { TableDefinitionRepository } from '../../src/adapters/table/repositories/TableDefinitionRepository.ts';
import { TableSubmissionRepository } from '../../src/adapters/table/repositories/TableSubmissionRepository.ts';
import type { ItemTable } from '../../src/adapters/table/ItemTable.ts';
import type { HandlerDeps } from '../../src/http/types.ts';
import { MockAuthenticator } from '../../src/local/auth.ts';
import { InlineJobQueue } from '../../src/local/inlineJobQueue.ts';
import { runAiJob } from '../../src/usecases/ai/index.ts';
import { bootstrapDefinitions } from '../../src/usecases/admin/bootstrap.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { HeaderAuthenticator, SequenceIds, SpyLogger, SteppedClock } from './fakes.ts';

export interface TestRuntime {
  deps: HandlerDeps;
  table: ItemTable;
  logger: SpyLogger;
  definitions: TableDefinitionRepository;
  /** The in-process queue; `await queue.idle()` waits for every job that was queued. */
  queue: InlineJobQueue;
}

export async function buildTestDeps(opts: { people?: Record<string, AuthContext>; bootstrap?: boolean; /** Default: a model that is not configured, like a local run with no key. */ llm?: LlmClient; aiResponseFormat?: 'json_schema' | 'json_object'; /** Default: in memory. The DynamoDB Local tests pass a real table. */ table?: ItemTable } = {}): Promise<TestRuntime> {
  const table = opts.table ?? new MemoryItemTable();
  const clock = new SteppedClock();
  const ids = new SequenceIds('H');
  const logger = new SpyLogger();
  const definitions = new TableDefinitionRepository(table, clock, ids);
  const submissions = new TableSubmissionRepository(table, definitions);
  if (opts.bootstrap !== false) await bootstrapDefinitions({ definitions, store: definitions });
  const queue = new InlineJobQueue();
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
    capabilities: { scoringAvailable: true, attachmentsAvailable: true, phiWarning: true },
    aiJobs: new TableAiJobRepository(table),
    aiSuggestions: new TableSuggestionRepository(table),
    jobQueue: queue,
    llm: opts.llm ?? notConfigured,
    aiResponseFormat: opts.aiResponseFormat ?? 'json_schema',
  };
  queue.attach((message) => runAiJob(deps, message));
  return { deps, table, logger, definitions, queue };
}
