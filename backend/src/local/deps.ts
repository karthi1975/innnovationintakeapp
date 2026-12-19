export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Wires the local run: the production DynamoDB driver and repositories against the container, the
// mock authenticator, and the system clock and ids. This is the local composition root.
import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { fileURLToPath } from 'node:url';
import { SAMPLE_CHECK_ATTACHMENT_CONFIG } from '@intake/shared/api/attachments';
import type { EmbeddingClient, LlmClient, RequestIndexEntry } from '@intake/shared/ports/index';
import { OpenAiEmbeddingClient } from '../adapters/openai/OpenAiEmbeddingClient.ts';
import { TableRetrievalIndex } from '../adapters/table/repositories/TableRetrievalIndex.ts';
import { EmbeddingFailureSwitch } from './faults/EmbeddingFailureSwitch.ts';
import { DiskBlobStore } from './blob/DiskBlobStore.ts';
import { createDocumentTextExtractor } from '../adapters/documents/index.ts';
import { createDocumentClient, createDynamoClient } from '../adapters/dynamodb/client.ts';
import { DynamoItemTable } from '../adapters/dynamodb/DynamoItemTable.ts';
import type { ItemTable } from '../adapters/table/ItemTable.ts';
import { KEY_SECRET_NAME, OpenAiHipaaClient, openAiSettingsFromEnv, type ResponseFormat } from '../adapters/openai/OpenAiHipaaClient.ts';
import { EnvFileProvider } from '../adapters/secrets/envFile.ts';
import { TableAttachmentRepository } from '../adapters/table/repositories/TableAttachmentRepository.ts';
import { TableAiJobRepository } from '../adapters/table/repositories/TableAiJobRepository.ts';
import { TableSuggestionRepository } from '../adapters/table/repositories/TableSuggestionRepository.ts';
import { TableAttentionReader } from '../adapters/table/repositories/TableAttentionReader.ts';
import { TableDoorRepository } from '../adapters/table/repositories/TableDoorRepository.ts';
import { TableDefinitionRepository } from '../adapters/table/repositories/TableDefinitionRepository.ts';
import { TableSponsorRepository } from '../adapters/table/repositories/TableSponsorRepository.ts';
import { TableSettingsRepository } from '../adapters/table/repositories/TableSettingsRepository.ts';
import { TableSubmissionRepository } from '../adapters/table/repositories/TableSubmissionRepository.ts';
import { ConsoleJsonLogger, SystemClock, UlidGenerator } from '../http/system.ts';
import type { HandlerDeps } from '../http/types.ts';
import { MockAuthenticator } from './auth.ts';
import type { LocalConfig } from './config.ts';
import { createLocalControls, type LocalControls } from './controls/state.ts';
import { AiFailureSwitch } from './faults/AiFailureSwitch.ts';
import { switchedCapabilities } from './faults/capabilities.ts';
import { switchedVirusCheck } from './faults/virusCheckSwitches.ts';
import { InlineJobQueue } from './inlineJobQueue.ts';
import { SampleVirusCheck } from './scan/SampleVirusCheck.ts';
import { runAiJob } from '../usecases/ai/index.ts';

/** The gitignored file `npm run local:secrets` writes. Read once, into memory. */
/** Where the local run keeps uploaded files: the gitignored `.local/blobs` (never inside the source tree). */
export const BLOB_ROOT = fileURLToPath(new URL('../../../.local/blobs', import.meta.url));

/** The gitignored `.env` the local run reads its keys from. */
export const LOCAL_ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url));
const ENV_FILE = LOCAL_ENV_FILE;

export interface LocalRuntime {
  deps: HandlerDeps;
  /** Low-level client for table administration. */
  admin: DynamoDBClient;
  config: LocalConfig;
  definitions: TableDefinitionRepository;
  /** The disk store, for the server's `/local-blobs/*` routes. */
  blobs: DiskBlobStore;
  /** The test switches; the server shares this one object so a data reset can turn them all off (`controls.reset()`). */
  controls: LocalControls;
  /** The sample virus check behind `deps.scanner` (`idle()` for a clean stop). */
  scanner: SampleVirusCheck;
  /** The local job queue (`idle()` waits for every job). */
  queue: InlineJobQueue;
  /** Whether the AI key is set, as a yes or no. The value is never kept here, logged or shown. */
  aiKeyFound: boolean;
}

/** Test seams; the running app passes none of them. */
export interface LocalRuntimeOptions {
  controls?: LocalControls;
  /** Default: the DynamoDB Local table named by `config`. */
  table?: ItemTable;
  /** Default: the gitignored `.local/blobs`. */
  blobRoot?: string;
  /** Default: the gitignored `.env`. */
  envFile?: string;
  /** The real client the AI switch wraps. Default: the `llm` client when given, else the University endpoint client. */
  inner?: LlmClient;
  /**
   * The AI profile chosen by `LLM_API_KEY` (ARCH-hosted-test §2.1), resolved by the entry point (`prepareLocalLlm`). Absent = the
   * University endpoint from `OPENAI_*`, exactly as before. The alternate model is the profile's own (none for the compatible one).
   */
  llm?: { client: LlmClient; responseFormat: ResponseFormat; keyFound: boolean; alternateModel?: string };
  /** The real embedding client the failure switch wraps. Default: the University endpoint client. Tests pass a fake. */
  innerEmbeddings?: EmbeddingClient;
  /** Whether index jobs ask for vectors (the later `LOCAL_ITR_EMBED` switch decides). Default false: words-only entries, no embedding call. */
  embed?: boolean;
}

export function buildLocalRuntime(config: LocalConfig, options: LocalRuntimeOptions = {}): LocalRuntime {
  const settings = { endpoint: config.dynamoEndpoint };
  const table = options.table ?? new DynamoItemTable(createDocumentClient(settings), config.table);
  const controls = options.controls ?? createLocalControls();
  // The endpoint is pinned: an OPENAI_BASE_URL anywhere else stops the server from starting.
  const openai = openAiSettingsFromEnv(process.env);
  const secrets = new EnvFileProvider(options.envFile ?? ENV_FILE);
  const queue = new InlineJobQueue();
  const clock = new SystemClock();
  const ids = new UlidGenerator();
  const definitions = new TableDefinitionRepository(table, clock, ids, { cachePublished: false });
  const submissions = new TableSubmissionRepository(table, definitions);
  const blobs = new DiskBlobStore({ root: options.blobRoot ?? config.blobRoot ?? BLOB_ROOT });
  const attachments = new TableAttachmentRepository(table);
  // The sample virus check reads the Virus check switch through plain fields and a delay (ARCH-local-mock 2.2).
  const virus = switchedVirusCheck(controls);
  const scanner = new SampleVirusCheck({ blobs, attachments, delayMs: virus.delayMs, switches: virus.switches });
  // Always the real endpoint. With no key it fails with `not_configured`; the AI switch only makes it fail or wait, and
  // there is no mock in the running app (D-23).
  const inner = options.inner ?? options.llm?.client ?? new OpenAiHipaaClient({ secrets, baseUrl: openai.baseUrl, model: openai.model, ...(openai.alternateModel !== undefined ? { alternateModel: openai.alternateModel } : {}) });
  const alternateModel = options.llm === undefined ? openai.alternateModel : options.llm.alternateModel;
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
    // Local: the SAMPLE rubric may run, uploads are allowed and the PHI warning is on (O-3, O-5), unless the Uploads and
    // Scoring switches say otherwise; they are read each time.
    capabilities: switchedCapabilities(controls),
    attachments,
    blobs,
    // Local: the sample virus check, so a finished upload is "Checking" and then clean or blocked (ARCH-local-mock 2.2).
    // It is not a malware scanner and never counts as one (D-43).
    attachmentConfig: SAMPLE_CHECK_ATTACHMENT_CONFIG,
    scanner,
    documentExtractor: createDocumentTextExtractor(),
    aiJobs: new TableAiJobRepository(table),
    aiSuggestions: new TableSuggestionRepository(table),
    jobQueue: queue,
    llm: new AiFailureSwitch({ inner, controls }),
    aiResponseFormat: options.llm?.responseFormat ?? openai.responseFormat,
    // The second model a task may name (`modelSetting: 'alternate'`); unset by default, so such a task fails `not_configured`.
    ...(alternateModel !== undefined ? { alternateModel } : {}),
    sponsors: new TableSponsorRepository(table, ids),
    settings: new TableSettingsRepository(table),
    // Similar-request index (ADR-A7). The embedding client sits behind the failure switch (the existing AI control); with `embed`
    // false (the default) it is never called.
    retrieval: {
      index: new TableRetrievalIndex<RequestIndexEntry>(table),
      embeddings: new EmbeddingFailureSwitch({ inner: options.innerEmbeddings ?? new OpenAiEmbeddingClient({ secrets, baseUrl: openai.baseUrl }), controls }),
      embed: options.embed ?? false,
    },
  };
  queue.attach((message) => runAiJob(deps, message));
  return { deps, admin: createDynamoClient(settings), config, definitions, blobs, controls, scanner, queue, aiKeyFound: options.llm?.keyFound ?? secrets.names().includes(KEY_SECRET_NAME) };
}
