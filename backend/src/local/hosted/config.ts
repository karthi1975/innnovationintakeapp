export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Settings of the hosted test site and its start-up refusals (ARCH-hosted-test §2.2 to §2.4, as amended by D-87: accounts instead of
// one shared password). `loadHostedConfig(env)` reads the process environment and either returns every setting, typed, or throws a
// `HostedConfigError`. Fail closed: a message names the setting and the rule, never a value.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeProfile, LlmProfileError, selectLlmProfile, type CompatibleProfile } from '../../adapters/llm/llmProfile.ts';
import { usableKey } from '../../adapters/openai/chatCompletionsWire.ts';
import { UNIVERSITY_HOST, normalizedHost } from '../../adapters/openai/OpenAiCompatibleClient.ts';
import { ProcessEnvProvider } from '../../adapters/secrets/processEnv.ts';
import { tableName } from '../../adapters/table/schema.ts';
import type { SeedProfile } from '../config.ts';
import { endpointOf, type AllowedEndpoint } from '../networkGuard.ts';
import { AccountsError, parseUsers, type Account } from './gate/accounts.ts';

/** The stage of the hosted table (`innovation-intake-hosted-main`). Fixed, so a setting cannot point the site at another table. */
export const HOSTED_STAGE = 'hosted';

export class HostedConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HostedConfigError';
  }
}

export interface AiSwitches {
  ai: boolean;
  checksAi: boolean;
  brief: boolean;
  insights: boolean;
  routingAi: boolean;
}

export interface HostedConfig {
  port: number;
  /** Lower-case bare host name; the only `Host` the site answers to (the health check answers any). */
  publicDomain: string;
  /** Accounts by lower-case user name. */
  users: ReadonlyMap<string, Account>;
  /** Signs the session cookie. A secret: never log it. */
  sessionSecret: string;
  sessionMinutes: number;
  dynamoEndpoint: string;
  dynamoAllowed: AllowedEndpoint;
  stage: string;
  table: string;
  dataDir: string;
  blobRoot: string;
  /** `frontend/dist-hosted`. */
  staticRoot: string;
  seedProfile: SeedProfile;
  resetStamp?: string;
  aiDailyCap: number;
  /** What the developer asked for. */
  itrRequested: AiSwitches;
  /** What takes effect: every switch is off without a key. */
  itr: AiSwitches;
  /** The OpenAI-compatible profile, or null: `LLM_API_KEY` is not set and AI is off. */
  llm: CompatibleProfile | null;
}

export interface LoadOptions {
  /** The repository root, for `frontend/dist-hosted` and the `.env` check. Default: this checkout. */
  repoRoot?: string;
  /** Used when `HOSTED_DATA_DIR` is not set. Default `/data`. */
  defaultDataDir?: string;
}

const DEFAULT_REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

const HOSTED_NAMES = [
  'HOSTED_TEST_MODE', 'HOSTED_PUBLIC_DOMAIN', 'HOSTED_USERS', 'HOSTED_SESSION_SECRET', 'HOSTED_SESSION_MINUTES', 'HOSTED_DYNAMODB_ENDPOINT',
  'HOSTED_DATA_DIR', 'HOSTED_SEED_PROFILE', 'HOSTED_RESET_STAMP', 'HOSTED_AI_DAILY_CAP',
  'HOSTED_ITR_AI', 'HOSTED_ITR_CHECKS_AI', 'HOSTED_ITR_BRIEF', 'HOSTED_ITR_INSIGHTS', 'HOSTED_ITR_ROUTING_AI',
] as const;
const LLM_NAMES = ['LLM_PROVIDER', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY', 'LLM_RESPONSE_FORMAT', 'LLM_REASONING_ALLOWANCE_TOKENS'] as const;
const UNIVERSITY_NAMES = ['OPENAI_BASE_URL', 'OPENAI_MODEL', 'OPENAI_ALTERNATE_MODEL', 'OPENAI_RESPONSE_FORMAT', 'OPEN_AI_API_KEY'] as const;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

type Env = Readonly<Record<string, string | undefined>>;

const refuse = (message: string): never => {
  throw new HostedConfigError(message);
};

function whole(raw: string | undefined, min: number, max: number): number | null {
  if (raw === undefined || !/^\d{1,9}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}

function onOff(env: Env, name: (typeof HOSTED_NAMES)[number]): boolean {
  const v = env[name];
  if (v === undefined || v === '' || v === 'off') return false;
  if (v === 'on') return true;
  return refuse(`${name} must be on or off.`);
}

function checkDomain(raw: string | undefined): string {
  const domain = raw?.trim().toLowerCase() ?? '';
  const label = '[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?';
  if (!new RegExp(`^(${label}\\.)+${label}$`).test(domain) || domain.length > 253) {
    return refuse('HOSTED_PUBLIC_DOMAIN must be set to the bare host name of the site, such as intake-test.up.railway.app: letters, digits, dots and hyphens, at least one dot; no https://, port or path.');
  }
  return domain;
}

function checkEndpoint(raw: string | undefined): { endpoint: string; allowed: AllowedEndpoint } {
  const rule = 'HOSTED_DYNAMODB_ENDPOINT must be http://<host>:<port> where the host is a name ending .railway.internal (or a loopback address, for tests).';
  const m = /^http:\/\/([A-Za-z0-9.\-[\]:]+?):(\d{1,5})$/.exec(raw ?? '');
  if (m === null) return refuse(rule);
  const host = (m[1] as string).toLowerCase();
  const port = Number(m[2]);
  const privateName = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.railway\.internal$/.test(host);
  if (port < 1 || port > 65535 || !(privateName || LOOPBACK.has(host))) return refuse(rule);
  const endpoint = `http://${host}:${port}`;
  return { endpoint, allowed: endpointOf(endpoint) };
}

function checkDataDir(raw: string | undefined, fallback: string): string {
  const dir = raw === undefined || raw === '' ? fallback : raw;
  if (!isAbsolute(dir)) return refuse('HOSTED_DATA_DIR must be an absolute path (the folder of the app disk, such as /data).');
  const probe = join(dir, `.write-test-${process.pid}`);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(probe, 'x');
    rmSync(probe);
  } catch {
    return refuse('HOSTED_DATA_DIR is not writable: a test file could not be written and deleted there. Check that the app disk is mounted and that the app user may write to it.');
  }
  return dir;
}

/** Loads and checks every setting. Async because the AI profile is chosen by the same module as the local run. */
export async function loadHostedConfig(env: Env, options: LoadOptions = {}): Promise<HostedConfig> {
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT;
  const set = (name: string): string | undefined => (env[name] === undefined || env[name] === '' ? undefined : env[name]);

  // 1 to 3
  if (env['HOSTED_TEST_MODE'] !== 'on') refuse('HOSTED_TEST_MODE must be exactly on. The hosted test site starts only when you say so.');
  const port = whole(env['PORT'], 1, 65535);
  if (port === null) refuse('PORT must be a whole number from 1 to 65535 (the host gives it to the app).');
  const publicDomain = checkDomain(env['HOSTED_PUBLIC_DOMAIN']);

  // Accounts (D-87), the signing secret and the session length.
  let users: Map<string, Account>;
  try {
    users = parseUsers(env['HOSTED_USERS']);
  } catch (error) {
    if (error instanceof AccountsError) return refuse(error.message);
    throw error;
  }
  const secret = env['HOSTED_SESSION_SECRET'] ?? '';
  if (secret.length < 32 || secret.length > 512) refuse('HOSTED_SESSION_SECRET must be set to a random text of at least 32 characters (for example from openssl rand -base64 48).');
  const sessionRaw = set('HOSTED_SESSION_MINUTES');
  const sessionMinutes = sessionRaw === undefined ? 60 : whole(sessionRaw, 5, 720);
  if (sessionMinutes === null) refuse('HOSTED_SESSION_MINUTES must be a whole number from 5 to 720 (default 60).');

  const database = checkEndpoint(env['HOSTED_DYNAMODB_ENDPOINT']);
  const dataDir = checkDataDir(env['HOSTED_DATA_DIR'], options.defaultDataDir ?? '/data');
  const staticRoot = join(repoRoot, 'frontend', 'dist-hosted');
  if (!existsSync(join(staticRoot, 'index.html'))) refuse('The web pages are not built: frontend/dist-hosted/index.html does not exist. Run npm run build:hosted first.');
  if (existsSync(join(repoRoot, '.env'))) refuse('A .env file exists at the repository root. The hosted site never reads one; a key file was copied in by mistake. Remove it from the image.');

  // 10 to 12: names that do not belong.
  const names = Object.keys(env).filter((n) => env[n] !== undefined && env[n] !== '');
  if (names.some((n) => n.startsWith('LOCAL_'))) refuse('LOCAL_ settings are for the local run; the hosted site uses HOSTED_ settings. Remove every LOCAL_ variable.');
  const university = UNIVERSITY_NAMES.find((n) => names.includes(n));
  if (university !== undefined) refuse(`${university} is a University endpoint setting. The hosted site never uses the University endpoint; remove it.`);
  const unknown = names.find((n) => (n.startsWith('HOSTED_') && !(HOSTED_NAMES as readonly string[]).includes(n)) || (n.startsWith('LLM_') && !(LLM_NAMES as readonly string[]).includes(n)));
  if (unknown !== undefined) refuse(`${unknown} is not a setting of the hosted site (a typo, or a setting that was removed).`);

  // 13
  const itrRequested: AiSwitches = {
    ai: onOff(env, 'HOSTED_ITR_AI'),
    checksAi: onOff(env, 'HOSTED_ITR_CHECKS_AI'),
    brief: onOff(env, 'HOSTED_ITR_BRIEF'),
    insights: onOff(env, 'HOSTED_ITR_INSIGHTS'),
    routingAi: onOff(env, 'HOSTED_ITR_ROUTING_AI'),
  };
  if (itrRequested.ai && itrRequested.checksAi) refuse('HOSTED_ITR_AI and HOSTED_ITR_CHECKS_AI cannot both be on: turn one of them off.');
  if (itrRequested.ai && itrRequested.routingAi) refuse('HOSTED_ITR_AI and HOSTED_ITR_ROUTING_AI cannot both be on: turn one of them off.');

  // 14
  const profileRaw = set('HOSTED_SEED_PROFILE');
  if (profileRaw !== undefined && profileRaw !== 'frontDoor' && profileRaw !== 'classic') refuse('HOSTED_SEED_PROFILE must be frontDoor or classic.');
  const stamp = set('HOSTED_RESET_STAMP');
  if (stamp !== undefined && !/^[A-Za-z0-9._-]{1,64}$/.test(stamp)) refuse('HOSTED_RESET_STAMP must be 1 to 64 characters: letters, digits and . _ -');
  const capRaw = set('HOSTED_AI_DAILY_CAP');
  const aiDailyCap = capRaw === undefined ? 300 : whole(capRaw, 1, 5000);
  if (aiDailyCap === null) refuse('HOSTED_AI_DAILY_CAP must be a whole number from 1 to 5000 (default 300).');

  // 15 and 16
  const baseUrl = set('LLM_BASE_URL');
  if (baseUrl !== undefined) {
    let host = '';
    try {
      host = normalizedHost(new URL(baseUrl).hostname);
    } catch {
      /* shape is checked below, when a key is set */
    }
    if (host === UNIVERSITY_HOST) refuse('LLM_BASE_URL must not be the University endpoint. The hosted site never uses it.');
  }
  let llm: CompatibleProfile | null = null;
  if (usableKey(env['LLM_API_KEY']) !== null) {
    try {
      // The key comes from the process environment here (there is no .env); the shell-key refusal of the local run does not apply.
      const profile = await selectLlmProfile({ env: { ...env, LLM_API_KEY: undefined }, secrets: new ProcessEnvProvider(env, ['LLM_API_KEY']) });
      if (profile.kind !== 'openaiCompatible') return refuse('The AI profile could not be chosen.');
      llm = profile;
    } catch (error) {
      if (error instanceof LlmProfileError) return refuse(error.message);
      throw error;
    }
  }

  const itr: AiSwitches = llm === null ? { ai: false, checksAi: false, brief: false, insights: false, routingAi: false } : itrRequested;
  return {
    port: port as number,
    publicDomain,
    users,
    sessionSecret: secret,
    sessionMinutes: sessionMinutes as number,
    dynamoEndpoint: database.endpoint,
    dynamoAllowed: database.allowed,
    stage: HOSTED_STAGE,
    table: tableName(HOSTED_STAGE),
    dataDir,
    blobRoot: join(dataDir, 'blobs'),
    staticRoot,
    seedProfile: profileRaw === 'classic' ? 'classic' : 'frontDoor',
    ...(stamp !== undefined ? { resetStamp: stamp } : {}),
    aiDailyCap: aiDailyCap as number,
    itrRequested,
    itr,
    llm,
  };
}

const SWITCH_NAMES: Record<keyof AiSwitches, string> = { ai: 'HOSTED_ITR_AI', checksAi: 'HOSTED_ITR_CHECKS_AI', brief: 'HOSTED_ITR_BRIEF', insights: 'HOSTED_ITR_INSIGHTS', routingAi: 'HOSTED_ITR_ROUTING_AI' };

/** The lines printed at start-up. Names, hosts and counts only: never a key, a hash, a secret or a user name. */
export function startLines(config: HostedConfig): string[] {
  if (config.llm !== null) return [describeProfile(config.llm)];
  const ignored = (Object.keys(SWITCH_NAMES) as (keyof AiSwitches)[]).filter((k) => config.itrRequested[k]).map((k) => SWITCH_NAMES[k]);
  return [
    'AI: off (LLM_API_KEY is not set). AI switches are treated as off.',
    ...(ignored.length > 0 ? [`Ignored without a key: ${ignored.join(', ')}.`] : []),
  ];
}
