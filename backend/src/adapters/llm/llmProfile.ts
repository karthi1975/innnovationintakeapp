// Which language-model service the app calls (ARCH-hosted-test §2.1, §7). One rule, in one place: when `LLM_API_KEY` is set, every chat
// call uses the OpenAI-compatible profile; when it is not, the University profile, exactly as before. Every entry point (the local
// server, `local:reset`, `local:reindex`, the evaluation scripts) asks this module; none decides on its own.
//
// Where things are read: the key only from the secret provider (the gitignored `.env`), never from the shell (a key in the shell is
// refused). The other `LLM_*` settings from the shell first, then the secret provider. Nothing here prints or keeps the key.
import type { EmbeddingClient, LlmClient, SecretProvider } from '@intake/shared/ports/index';
import { OpenAiCompatibleClient, COMPATIBLE_KEY_SECRET_NAME, CompatibleSettingsError, compatibleSettingsFrom, UNIVERSITY_HOST } from '../openai/OpenAiCompatibleClient.ts';
import { KEY_SECRET_NAME, OpenAiHipaaClient, openAiSettingsFromEnv, type ResponseFormat } from '../openai/OpenAiHipaaClient.ts';
import { usableKey } from '../openai/chatCompletionsWire.ts';
import { DisabledEmbeddingClient } from './disabled.ts';

/** The University endpoint, from `OPENAI_*` settings. Carries the same fields as `OpenAiSettings`. */
export interface UniversityProfile {
  kind: 'university';
  baseUrl: string;
  host: string;
  model: string;
  alternateModel?: string;
  responseFormat: ResponseFormat;
  /** Whether `OPEN_AI_API_KEY` is set. */
  keyFound: boolean;
}

/** An OpenAI-compatible service, from `LLM_*` settings. */
export interface CompatibleProfile {
  kind: 'openaiCompatible';
  baseUrl: string;
  host: string;
  model: string;
  responseFormat: ResponseFormat;
  reasoningAllowanceTokens: number;
  /** Always true: the profile is chosen because the key is set. */
  keyFound: true;
}

export type LlmProfile = UniversityProfile | CompatibleProfile;

/** The profile cannot be chosen. The message is plain words and never contains a setting's value or the key. */
export class LlmProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmProfileError';
  }
}

export const SHELL_KEY_MESSAGE = 'Keys are read only from .env. Unset LLM_API_KEY in the shell and put it in .env.';

export interface SelectOptions {
  /** The shell environment. */
  env: Readonly<Record<string, string | undefined>>;
  /** The gitignored `.env`. */
  secrets: SecretProvider;
}

const LLM_SETTING_NAMES = ['LLM_PROVIDER', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_RESPONSE_FORMAT', 'LLM_REASONING_ALLOWANCE_TOKENS'] as const;

/**
 * Chooses the profile. Throws `LlmProfileError` (a plain message) for a key in the shell or a bad `LLM_*` setting. With no key it
 * returns the University profile from `OPENAI_*` in the shell and may throw what `openAiSettingsFromEnv` throws, as it always did.
 */
export async function selectLlmProfile(options: SelectOptions): Promise<LlmProfile> {
  const { env, secrets } = options;
  const shellKey = env[COMPATIBLE_KEY_SECRET_NAME];
  if (shellKey !== undefined && shellKey.trim() !== '') throw new LlmProfileError(SHELL_KEY_MESSAGE);

  const key = usableKey(await secrets.get(COMPATIBLE_KEY_SECRET_NAME));
  if (key === null) {
    const settings = openAiSettingsFromEnv(env);
    const universityKey = (await secrets.get(KEY_SECRET_NAME))?.trim() ?? '';
    return { kind: 'university', host: UNIVERSITY_HOST, ...settings, keyFound: universityKey !== '' };
  }

  const fromFile = new Map<string, string>();
  for (const name of LLM_SETTING_NAMES) {
    const v = await secrets.get(name);
    if (v !== null) fromFile.set(name, v);
  }
  const read = (name: string): string | undefined => {
    const shell = env[name];
    return shell !== undefined && shell.trim() !== '' ? shell : fromFile.get(name);
  };
  try {
    const s = compatibleSettingsFrom(read);
    return { kind: 'openaiCompatible', baseUrl: s.baseUrl, host: s.host, model: s.model, responseFormat: s.responseFormat, reasoningAllowanceTokens: s.reasoningAllowanceTokens, keyFound: true };
  } catch (error) {
    if (error instanceof CompatibleSettingsError) throw new LlmProfileError(error.message);
    throw error;
  }
}

/** The chat client for a profile. The key is read from `secrets` at call time. */
export function createLlmClient(profile: LlmProfile, secrets: SecretProvider): LlmClient {
  if (profile.kind === 'openaiCompatible') {
    return new OpenAiCompatibleClient({ secrets, baseUrl: profile.baseUrl, model: profile.model, reasoningAllowanceTokens: profile.reasoningAllowanceTokens });
  }
  return new OpenAiHipaaClient({ secrets, baseUrl: profile.baseUrl, model: profile.model, ...(profile.alternateModel !== undefined ? { alternateModel: profile.alternateModel } : {}) });
}

/** The embedding client to use in place of the University one, or undefined when the University client stays. */
export function embeddingClientOverride(profile: LlmProfile): EmbeddingClient | undefined {
  return profile.kind === 'openaiCompatible' ? new DisabledEmbeddingClient() : undefined;
}

/** The one line printed at start-up, at `local:reset` and by each evaluation. Host, model and format only; never the key. */
export function describeProfile(profile: LlmProfile): string {
  const service = profile.kind === 'openaiCompatible' ? 'OpenAI-compatible service' : 'University endpoint';
  return `AI provider: ${service} at ${profile.host}, model ${profile.model}, response format ${profile.responseFormat}. Key set: ${profile.keyFound ? 'yes' : 'no'}.`;
}

export const EMBEDDINGS_REFUSAL = 'Embeddings are not available with LLM_API_KEY set. Turn LOCAL_ITR_EMBED off, or remove LLM_API_KEY from .env.';

/** Refuses `LOCAL_ITR_EMBED=on` with the OpenAI-compatible profile (one AI host per run). */
export function assertEmbeddingsAllowed(profile: LlmProfile, embed: boolean): void {
  if (embed && profile.kind === 'openaiCompatible') throw new LlmProfileError(EMBEDDINGS_REFUSAL);
}

const UNIVERSITY_SETTINGS_REFUSAL =
  'Refused: the AI settings are not valid. OPENAI_BASE_URL must be unset or exactly the University HIPAA endpoint, and OPENAI_RESPONSE_FORMAT must be json_schema or json_object. Nothing was sent.';

export interface EvalSelectDeps {
  env: Readonly<Record<string, string | undefined>>;
  secrets: SecretProvider;
  print: (line: string) => void;
}

/**
 * The profile for a real evaluation run, or null after printing a refusal (the caller then exits 2). With no `LLM_API_KEY` the
 * refusals and their words are the same as before. On success the provider line is printed first.
 */
export async function selectEvalProfile(deps: EvalSelectDeps): Promise<LlmProfile | null> {
  let profile: LlmProfile;
  try {
    profile = await selectLlmProfile({ env: deps.env, secrets: deps.secrets });
  } catch (error) {
    if (error instanceof LlmProfileError) deps.print(`Refused: ${error.message} Nothing was sent.`);
    else deps.print(UNIVERSITY_SETTINGS_REFUSAL);
    return null;
  }
  if (profile.kind === 'university' && !profile.keyFound) {
    deps.print(`Refused: ${KEY_SECRET_NAME} is not set. Run: npm run local:secrets. Nothing was sent.`);
    return null;
  }
  deps.print(describeProfile(profile));
  return profile;
}
