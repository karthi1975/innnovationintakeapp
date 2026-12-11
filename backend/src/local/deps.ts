export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Wires the local run: the production DynamoDB driver and repositories against the container, the
// mock authenticator, and the system clock and ids. This is the local composition root.
import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { fileURLToPath } from 'node:url';
import { createDocumentClient, createDynamoClient } from '../adapters/dynamodb/client.ts';
import { DynamoItemTable } from '../adapters/dynamodb/DynamoItemTable.ts';
import { OpenAiHipaaClient, openAiSettingsFromEnv } from '../adapters/openai/OpenAiHipaaClient.ts';
import { EnvFileProvider } from '../adapters/secrets/envFile.ts';
import { TableAiJobRepository } from '../adapters/table/repositories/TableAiJobRepository.ts';
import { TableSuggestionRepository } from '../adapters/table/repositories/TableSuggestionRepository.ts';
import { TableAttentionReader } from '../adapters/table/repositories/TableAttentionReader.ts';
import { TableDoorRepository } from '../adapters/table/repositories/TableDoorRepository.ts';
import { TableDefinitionRepository } from '../adapters/table/repositories/TableDefinitionRepository.ts';
import { TableSubmissionRepository } from '../adapters/table/repositories/TableSubmissionRepository.ts';
import { ConsoleJsonLogger, SystemClock, UlidGenerator } from '../http/system.ts';
import type { HandlerDeps } from '../http/types.ts';
import { MockAuthenticator } from './auth.ts';
import type { LocalConfig } from './config.ts';
import { InlineJobQueue } from './inlineJobQueue.ts';
import { runAiJob } from '../usecases/ai/index.ts';

/** The gitignored file `npm run local:secrets` writes. Read once, into memory. */
const ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));

export interface LocalRuntime {
  deps: HandlerDeps;
  /** Low-level client for table administration. */
  admin: DynamoDBClient;
  config: LocalConfig;
  definitions: TableDefinitionRepository;
}

export function buildLocalRuntime(config: LocalConfig): LocalRuntime {
  const settings = { endpoint: config.dynamoEndpoint };
  const table = new DynamoItemTable(createDocumentClient(settings), config.table);
  // The endpoint is pinned: an OPENAI_BASE_URL anywhere else stops the server from starting.
  const openai = openAiSettingsFromEnv(process.env);
  const secrets = new EnvFileProvider(ENV_FILE);
  const queue = new InlineJobQueue();
  const clock = new SystemClock();
  const ids = new UlidGenerator();
  const definitions = new TableDefinitionRepository(table, clock, ids);
  const submissions = new TableSubmissionRepository(table, definitions);
  const deps: HandlerDeps = {
    authenticator: new MockAuthenticator(),
    logger: new ConsoleJsonLogger(),
    clock,
    ids,
    definitions,
    definitionStore: definitions,
    submissionReader: submissions,
    submissionWriter: submissions,
    attention: new TableAttentionReader(table),
    doors: new TableDoorRepository(table),
    // Local: the SAMPLE rubric may run, uploads are allowed, and the PHI warning is on (O-3, O-5).
    capabilities: { scoringAvailable: true, attachmentsAvailable: true, phiWarning: true },
    aiJobs: new TableAiJobRepository(table),
    aiSuggestions: new TableSuggestionRepository(table),
    jobQueue: queue,
    // Always the real endpoint. With no key it fails with `not_configured`; there is no mock in the running app (D-23).
    llm: new OpenAiHipaaClient({ secrets, baseUrl: openai.baseUrl, model: openai.model }),
    aiResponseFormat: openai.responseFormat,
  };
  queue.attach((message) => runAiJob(deps, message));
  return { deps, admin: createDynamoClient(settings), config, definitions };
}
