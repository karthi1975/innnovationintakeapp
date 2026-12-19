export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Wires the hosted test site: the local runtime (same repositories, mock authenticator, disk blob store) with the AI profile chosen by
// `LLM_API_KEY` in the process environment, behind a daily cap, and no embeddings (ARCH-hosted-test §2.3, §6, §9). There is no `.env`.
import { join } from 'node:path';
import type { EmbeddingClient, LlmClient } from '@intake/shared/ports/index';
import { createDocumentClient } from '../../adapters/dynamodb/client.ts';
import { DynamoItemTable } from '../../adapters/dynamodb/DynamoItemTable.ts';
import { createLlmClient } from '../../adapters/llm/llmProfile.ts';
import { DisabledEmbeddingClient, DisabledLlmClient } from '../../adapters/llm/disabled.ts';
import { ProcessEnvProvider } from '../../adapters/secrets/processEnv.ts';
import type { ItemTable } from '../../adapters/table/ItemTable.ts';
import type { LocalConfig } from '../config.ts';
import { buildLocalRuntime, type LocalRuntime } from '../deps.ts';
import { DailyCapLlmClient } from './dailyCap.ts';
import type { HostedConfig } from './config.ts';

export interface HostedRuntimeOptions {
  /** Default: the DynamoDB table named by the config. */
  table?: ItemTable;
  /** Epoch milliseconds, for the daily cap. */
  now: () => number;
  /** The process environment, for `LLM_API_KEY` only. Default `process.env`. */
  env?: Readonly<Record<string, string | undefined>>;
  /** Test seam: the AI client the cap wraps. */
  llmClient?: LlmClient;
  /** Test seam. */
  embeddings?: EmbeddingClient;
}

/** The local-run settings the hosted site shares with the local composition root. */
export function localConfigOf(config: HostedConfig): LocalConfig {
  return {
    seedProfile: config.seedProfile,
    itrAi: config.itr.ai,
    itrChecksAi: config.itr.checksAi,
    itrBrief: config.itr.brief,
    itrInsights: config.itr.insights,
    itrEmbed: false,
    itrRoutingAi: config.itr.routingAi,
    dynamoEndpoint: config.dynamoEndpoint,
    dynamoAllowed: config.dynamoAllowed,
    stage: config.stage,
    table: config.table,
    host: '127.0.0.1',
    port: config.port,
    blobRoot: config.blobRoot,
  };
}

/** The local runtime plus the table it uses (the reset marker is read and written through it). */
export type HostedRuntime = LocalRuntime & { table: ItemTable };

export function buildHostedRuntime(config: HostedConfig, options: HostedRuntimeOptions): HostedRuntime {
  const secrets = new ProcessEnvProvider(options.env ?? process.env, ['LLM_API_KEY']);
  const chat: LlmClient = options.llmClient ?? (config.llm !== null ? createLlmClient(config.llm, secrets) : new DisabledLlmClient());
  const capped = new DailyCapLlmClient({ inner: chat, cap: config.aiDailyCap, now: options.now });
  const table = options.table ?? new DynamoItemTable(createDocumentClient({ endpoint: config.dynamoEndpoint }), config.table);
  const runtime = buildLocalRuntime(localConfigOf(config), {
    table,
    blobRoot: config.blobRoot,
    // There is no `.env` on the hosted site: this path never exists, so the runtime reads no file.
    envFile: join(config.dataDir, 'no-env-file'),
    llm: { client: capped, responseFormat: config.llm?.responseFormat ?? 'json_schema', keyFound: config.llm !== null },
    innerEmbeddings: options.embeddings ?? new DisabledEmbeddingClient(),
    embed: false,
  });
  return { ...runtime, table };
}
