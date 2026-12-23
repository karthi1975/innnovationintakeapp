export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Local run settings. Everything has a default that matches docker-compose.local.yml and the Vite proxy.
import { tableName } from '../adapters/table/schema.ts';
import { endpointOf, type AllowedEndpoint } from './networkGuard.ts';

/** Which sample data a reset loads: the front door (IT request and nine examples) or the classic seed (ARCH-intelligent-routing ADR-R5). */
export type SeedProfile = 'frontDoor' | 'classic';
const SEED_PROFILES: readonly SeedProfile[] = ['frontDoor', 'classic'];

export interface LocalConfig {
  /** The seed profile for `prepare` and `reset`; `frontDoor` unless `LOCAL_SEED_PROFILE=classic`. */
  seedProfile: SeedProfile;
  /** `LOCAL_ITR_AI=on`: the next reset publishes the IT request with AI-suggested routing answers (IR-12). Off by default. */
  itrAi: boolean;
  /** `LOCAL_ITR_CHECKS_AI=on`: the next reset publishes the IT request with the AI layer of the checks before Send, and no suggested answers. Off by default. */
  itrChecksAi: boolean;
  /** `LOCAL_ITR_BRIEF=on`: the next reset publishes the IT request with the domain brief (door draft version 2 with similar past requests) on each IT domain's door. Off by default. Can be on with either AI switch. */
  itrBrief: boolean;
  /** `LOCAL_ITR_INSIGHTS=on`: the next reset publishes the IT request with the combined insights for governance (the committee summary as points by domain and where the domains differ). Off by default. Can be on with any other switch. */
  itrInsights: boolean;
  /** `LOCAL_ITR_EMBED=on`: index jobs ask the embedding endpoint for a vector (ARCH-ai-assistance 2.3). Off by default: words-only entries, no embedding call. */
  itrEmbed: boolean;
  /** `LOCAL_ITR_ROUTING_AI=on`: the next reset publishes the IT request with the routing-adds task (AI adds domains the answers missed, after Send). Off by default. Not with LOCAL_ITR_AI; works with the others. */
  itrRoutingAi: boolean;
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
  const itrChecksAi = env['LOCAL_ITR_CHECKS_AI'];
  if (itrChecksAi !== undefined && itrChecksAi !== '' && itrChecksAi !== 'on' && itrChecksAi !== 'off') {
    throw new Error(`LOCAL_ITR_CHECKS_AI must be on or off. "${itrChecksAi}" is not one of them.`);
  }
  if (itrAi === 'on' && itrChecksAi === 'on') {
    throw new Error('LOCAL_ITR_AI and LOCAL_ITR_CHECKS_AI cannot both be on yet: the first turns on suggested routing answers, the second only the checks before Send. Turn one of them off.');
  }
  const itrRoutingAi = env['LOCAL_ITR_ROUTING_AI'];
  if (itrRoutingAi !== undefined && itrRoutingAi !== '' && itrRoutingAi !== 'on' && itrRoutingAi !== 'off') {
    throw new Error(`LOCAL_ITR_ROUTING_AI must be on or off. "${itrRoutingAi}" is not one of them.`);
  }
  if (itrAi === 'on' && itrRoutingAi === 'on') {
    throw new Error('LOCAL_ITR_AI and LOCAL_ITR_ROUTING_AI cannot both be on: suggested routing answers are off while AI adds domains after Send. Turn one of them off.');
  }
  const itrBrief = env['LOCAL_ITR_BRIEF'];
  if (itrBrief !== undefined && itrBrief !== '' && itrBrief !== 'on' && itrBrief !== 'off') {
    throw new Error(`LOCAL_ITR_BRIEF must be on or off. "${itrBrief}" is not one of them.`);
  }
  const itrInsights = env['LOCAL_ITR_INSIGHTS'];
  if (itrInsights !== undefined && itrInsights !== '' && itrInsights !== 'on' && itrInsights !== 'off') {
    throw new Error(`LOCAL_ITR_INSIGHTS must be on or off. "${itrInsights}" is not one of them.`);
  }
  const itrEmbed = env['LOCAL_ITR_EMBED'];
  if (itrEmbed !== undefined && itrEmbed !== '' && itrEmbed !== 'on' && itrEmbed !== 'off') {
    throw new Error(`LOCAL_ITR_EMBED must be on or off. "${itrEmbed}" is not one of them.`);
  }
  const blobRoot = env['LOCAL_BLOB_ROOT'];
  return { seedProfile, itrAi: itrAi === 'on', itrChecksAi: itrChecksAi === 'on', itrBrief: itrBrief === 'on', itrInsights: itrInsights === 'on', itrEmbed: itrEmbed === 'on', itrRoutingAi: itrRoutingAi === 'on', dynamoEndpoint, dynamoAllowed: allowed, stage, table: tableName(stage), host: '127.0.0.1', port, ...(blobRoot !== undefined && blobRoot !== '' ? { blobRoot } : {}) };
}
