export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// How the local entry points (server, `local:reset`, `local:reindex`) pick the AI profile and the outbound allowlist from it
// (ARCH-hosted-test §2.1, §7.6). They call this; none decides on its own.
import type { EmbeddingClient } from '@intake/shared/ports/index';
import { assertEmbeddingsAllowed, createLlmClient, describeProfile, embeddingClientOverride, selectLlmProfile, type LlmProfile } from '../adapters/llm/llmProfile.ts';
import { EnvFileProvider } from '../adapters/secrets/envFile.ts';
import { LOCAL_ENV_FILE, type LocalRuntimeOptions } from './deps.ts';
import { OPENAI_LOCAL_ENDPOINT, type AllowedEndpoint } from './networkGuard.ts';

export interface PreparedLocalLlm {
  profile: LlmProfile;
  /** The two options `buildLocalRuntime` takes for this profile. */
  options: Pick<LocalRuntimeOptions, 'llm'> & { innerEmbeddings?: EmbeddingClient };
}

export interface PrepareOptions {
  env?: Readonly<Record<string, string | undefined>>;
  envFile?: string;
  /** `LOCAL_ITR_EMBED`: refused with the OpenAI-compatible profile. */
  embed: boolean;
}

/** Chooses the profile and builds its client. Throws `LlmProfileError` (plain words) or a University settings error, as before. */
export async function prepareLocalLlm(options: PrepareOptions): Promise<PreparedLocalLlm> {
  const secrets = new EnvFileProvider(options.envFile ?? LOCAL_ENV_FILE);
  const profile = await selectLlmProfile({ env: options.env ?? process.env, secrets });
  assertEmbeddingsAllowed(profile, options.embed);
  const embeddings = embeddingClientOverride(profile);
  return {
    profile,
    options: {
      llm: { client: createLlmClient(profile, secrets), responseFormat: profile.responseFormat, keyFound: profile.keyFound, ...(profile.kind === 'university' && profile.alternateModel !== undefined ? { alternateModel: profile.alternateModel } : {}) },
      ...(embeddings !== undefined ? { innerEmbeddings: embeddings } : {}),
    },
  };
}

/** The AI host a profile may reach: the compatible host on 443, or the University host. */
export function aiEndpointOf(profile: LlmProfile): AllowedEndpoint {
  return profile.kind === 'openaiCompatible' ? { host: profile.host, port: 443 } : OPENAI_LOCAL_ENDPOINT;
}

/** The outbound allowlist for a run: the database, plus exactly the active profile's AI host when `needsAi`. */
export function outboundFor(profile: LlmProfile, database: AllowedEndpoint, needsAi: boolean): AllowedEndpoint[] {
  return needsAi ? [database, aiEndpointOf(profile)] : [database];
}

export { describeProfile };
