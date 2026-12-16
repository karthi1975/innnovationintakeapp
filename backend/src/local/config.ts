export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Local run settings. Everything has a default that matches docker-compose.local.yml and the Vite proxy.
import { tableName } from '../adapters/table/schema.ts';
import { endpointOf, type AllowedEndpoint } from './networkGuard.ts';

/** Which sample data a reset loads: the front door (IT request and six examples) or the classic seed (ARCH-intelligent-routing ADR-R5). */
export type SeedProfile = 'frontDoor' | 'classic';
const SEED_PROFILES: readonly SeedProfile[] = ['frontDoor', 'classic'];

export interface LocalConfig {
  /** The seed profile for `prepare` and `reset`; `frontDoor` unless `LOCAL_SEED_PROFILE=classic`. */
  seedProfile: SeedProfile;
  /** `LOCAL_ITR_AI=on`: the next reset publishes the IT request with AI-suggested routing answers (IR-12). Off by default. */
  itrAi: boolean;
  /** `LOCAL_ITR_EMBED=on`: index jobs ask the embedding endpoint for a vector (ARCH-ai-assistance 2.3). Off by default: words-only entries, no embedding call. */
  itrEmbed: boolean;
  dynamoEndpoint: string;
  dynamoAllowed: AllowedEndpoint;
  stage: string;
  table: string;
  host: '127.0.0.1';
  port: number;
  /** Where uploaded files are kept; unset means the repository's `.local/blobs`. Lets a second run keep its own files. */
  blobRoot?: string;
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function loadLocalConfig(env: NodeJS.ProcessEnv = process.env): LocalConfig {
  const dynamoEndpoint = env['LOCAL_DYNAMODB_ENDPOINT'] ?? 'http://127.0.0.1:8000';
  const allowed = endpointOf(dynamoEndpoint);
  // Fail closed: the local run never talks to a real AWS table.
  if (!LOOPBACK.has(allowed.host)) throw new Error('LOCAL_DYNAMODB_ENDPOINT must point at this machine (127.0.0.1).');
  const stage = env['LOCAL_STAGE'] ?? 'local';
  const port = Number(env['LOCAL_API_PORT'] ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('LOCAL_API_PORT must be a port number.');
  const profile = env['LOCAL_SEED_PROFILE'];
  if (profile !== undefined && profile !== '' && !SEED_PROFILES.includes(profile as SeedProfile)) {
    throw new Error(`LOCAL_SEED_PROFILE must be frontDoor or classic. "${profile}" is not one of them.`);
  }
  const seedProfile: SeedProfile = profile === 'classic' ? 'classic' : 'frontDoor';
  const itrAi = env['LOCAL_ITR_AI'];
  if (itrAi !== undefined && itrAi !== '' && itrAi !== 'on' && itrAi !== 'off') {
    throw new Error(`LOCAL_ITR_AI must be on or off. "${itrAi}" is not one of them.`);
  }
  const itrEmbed = env['LOCAL_ITR_EMBED'];
  if (itrEmbed !== undefined && itrEmbed !== '' && itrEmbed !== 'on' && itrEmbed !== 'off') {
    throw new Error(`LOCAL_ITR_EMBED must be on or off. "${itrEmbed}" is not one of them.`);
  }
  const blobRoot = env['LOCAL_BLOB_ROOT'];
  return { seedProfile, itrAi: itrAi === 'on', itrEmbed: itrEmbed === 'on', dynamoEndpoint, dynamoAllowed: allowed, stage, table: tableName(stage), host: '127.0.0.1', port, ...(blobRoot !== undefined && blobRoot !== '' ? { blobRoot } : {}) };
}
