import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIN_SCRYPT, formatUserEntry, hashPassword } from './gate/accounts.ts';
import { HostedConfigError, loadHostedConfig, startLines } from './config.ts';

// Every value below is a fake marker. The "values must not leak" checks use these recognisable strings.
const SECRET = 'fake-session-secret-0123456789abcdef-xyz';
const KEY = 'fake-llm-key-marker-0001';

let repo = '';
let dataDir = '';
let users = '';
let base: Record<string, string> = {};

beforeAll(async () => {
  repo = mkdtempSync(join(tmpdir(), 'intake-hosted-repo-'));
  mkdirSync(join(repo, 'frontend', 'dist-hosted'), { recursive: true });
  writeFileSync(join(repo, 'frontend', 'dist-hosted', 'index.html'), '<!doctype html>');
  dataDir = mkdtempSync(join(tmpdir(), 'intake-hosted-data-'));
  users = formatUserEntry('alice', await hashPassword('fake-alice-pass-1234', MIN_SCRYPT));
  base = {
    HOSTED_TEST_MODE: 'on',
    PORT: '8080',
    HOSTED_PUBLIC_DOMAIN: 'intake-test.example.org',
    HOSTED_USERS: users,
    HOSTED_SESSION_SECRET: SECRET,
    HOSTED_DYNAMODB_ENDPOINT: 'http://dynamodb.railway.internal:8000',
    HOSTED_DATA_DIR: dataDir,
  };
});
afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
  rmSync(dataDir, { recursive: true, force: true });
});

const load = (extra: Record<string, string | undefined> = {}, drop: string[] = []) => {
  const env: Record<string, string | undefined> = { ...base, ...extra };
  for (const name of drop) delete env[name];
  return loadHostedConfig(env, { repoRoot: repo });
};

/** The refusal's message, which must name `setting` and must not contain `secretValue`. */
async function refusal(extra: Record<string, string | undefined>, drop: string[], setting: string, secretValue?: string): Promise<string> {
  let message = '';
  try {
    await load(extra, drop);
  } catch (error) {
    expect(error).toBeInstanceOf(HostedConfigError);
    message = (error as Error).message;
  }
  expect(message, `expected a refusal naming ${setting}`).not.toBe('');
  expect(message).toContain(setting);
  if (secretValue !== undefined && secretValue.length >= 4) expect(message).not.toContain(secretValue);
  return message;
}

describe('a valid configuration', () => {
  it('is typed, with defaults, and says AI is off without LLM_API_KEY', async () => {
    const c = await load();
    expect(c).toMatchObject({
      port: 8080,
      publicDomain: 'intake-test.example.org',
      sessionMinutes: 60,
      dynamoEndpoint: 'http://dynamodb.railway.internal:8000',
      dataDir,
      blobRoot: join(dataDir, 'blobs'),
      staticRoot: join(repo, 'frontend', 'dist-hosted'),
      seedProfile: 'frontDoor',
      aiDailyCap: 300,
      llm: null,
    });
    expect(c.dynamoAllowed).toEqual({ host: 'dynamodb.railway.internal', port: 8000 });
    expect(c.users.has('alice')).toBe(true);
    expect(c.resetStamp).toBeUndefined();
    expect(startLines(c).join('\n')).toContain('AI: off (LLM_API_KEY is not set). AI switches are treated as off.');
  });

  it('without a key every HOSTED_ITR_* is effectively off, but the request is kept', async () => {
    const c = await load({ HOSTED_ITR_AI: 'on', HOSTED_ITR_BRIEF: 'on' });
    expect(c.itr).toEqual({ ai: false, checksAi: false, brief: false, insights: false, routingAi: false });
    expect(c.itrRequested.ai).toBe(true);
    expect(startLines(c).join('\n')).toContain('treated as off');
  });

  it('with a key it picks the OpenAI-compatible profile, and the switches count', async () => {
    const c = await load({ LLM_API_KEY: KEY, LLM_BASE_URL: 'https://inference.do-ai.run', LLM_MODEL: 'fake-model-1', HOSTED_ITR_AI: 'on' });
    expect(c.llm).toMatchObject({ kind: 'openaiCompatible', host: 'inference.do-ai.run', model: 'fake-model-1' });
    expect(c.itr.ai).toBe(true);
    const lines = startLines(c).join('\n');
    expect(lines).toContain('AI provider: OpenAI-compatible service at inference.do-ai.run, model fake-model-1');
    expect(lines).not.toContain(KEY);
  });

  it('accepts the settings the design allows', async () => {
    const c = await load({ HOSTED_SESSION_MINUTES: '5', HOSTED_SEED_PROFILE: 'classic', HOSTED_RESET_STAMP: '2026-12-18_1.a', HOSTED_AI_DAILY_CAP: '5000', HOSTED_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8000', HOSTED_PUBLIC_DOMAIN: 'Intake-Test.Example.ORG' });
    expect(c).toMatchObject({ sessionMinutes: 5, seedProfile: 'classic', resetStamp: '2026-12-18_1.a', aiDailyCap: 5000, publicDomain: 'intake-test.example.org' });
    expect((await load({ HOSTED_SESSION_MINUTES: '720' })).sessionMinutes).toBe(720);
  });

  it('treats an unusable LLM_API_KEY (a space inside) as not set', async () => {
    expect((await load({ LLM_API_KEY: 'has a space' })).llm).toBeNull();
  });
});

describe('start-up refusals (ARCH-hosted-test 2.4, amended by D-87)', () => {
  it('1. HOSTED_TEST_MODE is not exactly on', async () => {
    await refusal({ HOSTED_TEST_MODE: 'ON' }, [], 'HOSTED_TEST_MODE', 'ON');
    await refusal({}, ['HOSTED_TEST_MODE'], 'HOSTED_TEST_MODE');
  });

  it('2. PORT is missing or not a port number', async () => {
    await refusal({}, ['PORT'], 'PORT');
    for (const bad of ['0', '65536', '80.5', 'abc', '-1']) await refusal({ PORT: bad }, [], 'PORT', bad === '0' ? undefined : bad);
  });

  it('3. HOSTED_PUBLIC_DOMAIN is missing or not a bare host name', async () => {
    await refusal({}, ['HOSTED_PUBLIC_DOMAIN'], 'HOSTED_PUBLIC_DOMAIN');
    for (const bad of ['https://x.example.org', 'x.example.org:8080', 'x.example.org/path', 'nodots', 'a b.example.org', '-x.example.org']) {
      await refusal({ HOSTED_PUBLIC_DOMAIN: bad }, [], 'HOSTED_PUBLIC_DOMAIN', bad);
    }
  });

  it('4. HOSTED_USERS is missing, empty, malformed, duplicated or weak', async () => {
    await refusal({}, ['HOSTED_USERS'], 'HOSTED_USERS');
    await refusal({ HOSTED_USERS: '' }, [], 'HOSTED_USERS');
    await refusal({ HOSTED_USERS: 'alice:plain-text-marker-pass' }, [], 'HOSTED_USERS', 'plain-text-marker-pass');
    await refusal({ HOSTED_USERS: `${users},${users.replace('alice', 'ALICE')}` }, [], 'HOSTED_USERS');
    const weak = users.replace('scrypt$16384$', 'scrypt$8192$');
    await refusal({ HOSTED_USERS: weak }, [], 'HOSTED_USERS', weak);
  });

  it('4b. the old shared-password variable is refused as unknown', async () => {
    await refusal({ HOSTED_ACCESS_PASSWORD: 'fake-old-password-marker' }, [], 'HOSTED_ACCESS_PASSWORD', 'fake-old-password-marker');
  });

  it('5. HOSTED_SESSION_SECRET is missing or shorter than 32 characters', async () => {
    await refusal({}, ['HOSTED_SESSION_SECRET'], 'HOSTED_SESSION_SECRET');
    await refusal({ HOSTED_SESSION_SECRET: 'fake-short-secret' }, [], 'HOSTED_SESSION_SECRET', 'fake-short-secret');
  });

  it('5b. HOSTED_SESSION_MINUTES must be a whole number from 5 to 720', async () => {
    for (const bad of ['4', '721', '1.5', 'x']) await refusal({ HOSTED_SESSION_MINUTES: bad }, [], 'HOSTED_SESSION_MINUTES', bad);
  });

  it('6. HOSTED_DYNAMODB_ENDPOINT is missing, malformed, or not a private or loopback host', async () => {
    await refusal({}, ['HOSTED_DYNAMODB_ENDPOINT'], 'HOSTED_DYNAMODB_ENDPOINT');
    for (const bad of ['https://dynamodb.railway.internal:8000', 'http://dynamodb.railway.internal', 'http://dynamodb.railway.internal:8000/x', 'http://dynamodb.us-west-2.amazonaws.com:8000', 'http://example.org:8000', 'dynamodb.railway.internal:8000']) {
      await refusal({ HOSTED_DYNAMODB_ENDPOINT: bad }, [], 'HOSTED_DYNAMODB_ENDPOINT', bad);
    }
  });

  it('7. HOSTED_DATA_DIR is not absolute, or cannot be written', async () => {
    await refusal({ HOSTED_DATA_DIR: 'relative/dir' }, [], 'HOSTED_DATA_DIR', 'relative/dir');
    const file = join(dataDir, 'a-file');
    writeFileSync(file, 'x');
    await refusal({ HOSTED_DATA_DIR: join(file, 'under') }, [], 'HOSTED_DATA_DIR', file);
  });

  it('7b. HOSTED_DATA_DIR defaults to /data (checked, so a machine without it refuses)', async () => {
    const env: Record<string, string | undefined> = { ...base };
    delete env['HOSTED_DATA_DIR'];
    const c = await loadHostedConfig(env, { repoRoot: repo, defaultDataDir: dataDir });
    expect(c.dataDir).toBe(dataDir);
  });

  it('8. the web build is missing', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'intake-hosted-empty-'));
    try {
      await expect(loadHostedConfig({ ...base }, { repoRoot: empty })).rejects.toThrow(/npm run build:hosted/);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('9. a .env file exists at the repository root', async () => {
    const withEnv = mkdtempSync(join(tmpdir(), 'intake-hosted-env-'));
    try {
      mkdirSync(join(withEnv, 'frontend', 'dist-hosted'), { recursive: true });
      writeFileSync(join(withEnv, 'frontend', 'dist-hosted', 'index.html'), 'x');
      writeFileSync(join(withEnv, '.env'), 'FAKE_MARKER_IN_ENV=1');
      await expect(loadHostedConfig({ ...base }, { repoRoot: withEnv })).rejects.toThrow(/\.env/);
    } finally {
      rmSync(withEnv, { recursive: true, force: true });
    }
  });

  it('10. any LOCAL_ setting', async () => {
    const m = await refusal({ LOCAL_ITR_AI: 'on' }, [], 'LOCAL_', 'on');
    expect(m).toContain('HOSTED_');
  });

  it('11. any University setting', async () => {
    for (const name of ['OPENAI_BASE_URL', 'OPENAI_MODEL', 'OPENAI_ALTERNATE_MODEL', 'OPENAI_RESPONSE_FORMAT', 'OPEN_AI_API_KEY']) {
      await refusal({ [name]: 'fake-university-marker' }, [], name, 'fake-university-marker');
    }
  });

  it('12. an unknown HOSTED_ or LLM_ name', async () => {
    await refusal({ HOSTED_ITR_EMBED: 'on' }, [], 'HOSTED_ITR_EMBED');
    await refusal({ LLM_MODLE: 'x' }, [], 'LLM_MODLE');
  });

  it('13. a HOSTED_ITR_* value that is not on or off, or a forbidden pair', async () => {
    await refusal({ HOSTED_ITR_BRIEF: 'maybe' }, [], 'HOSTED_ITR_BRIEF', 'maybe');
    await refusal({ HOSTED_ITR_AI: 'on', HOSTED_ITR_CHECKS_AI: 'on' }, [], 'HOSTED_ITR_AI');
    await refusal({ HOSTED_ITR_AI: 'on', HOSTED_ITR_ROUTING_AI: 'on' }, [], 'HOSTED_ITR_ROUTING_AI');
  });

  it('13b. the forbidden pairs are refused with no key too (a typo should not wait for a key)', async () => {
    await expect(load({ HOSTED_ITR_AI: 'on', HOSTED_ITR_CHECKS_AI: 'on' })).rejects.toThrow(HostedConfigError);
  });

  it('14. seed profile, reset stamp, daily cap', async () => {
    await refusal({ HOSTED_SEED_PROFILE: 'other' }, [], 'HOSTED_SEED_PROFILE', 'other');
    await refusal({ HOSTED_RESET_STAMP: 'x'.repeat(65) }, [], 'HOSTED_RESET_STAMP');
    await refusal({ HOSTED_RESET_STAMP: 'has space' }, [], 'HOSTED_RESET_STAMP', 'has space');
    for (const bad of ['0', '5001', '1.5', 'x']) await refusal({ HOSTED_AI_DAILY_CAP: bad }, [], 'HOSTED_AI_DAILY_CAP', bad);
  });

  it('15. LLM_BASE_URL at the University host, with or without a key', async () => {
    const url = 'https://us.api.openai.com';
    await refusal({ LLM_BASE_URL: url }, [], 'LLM_BASE_URL');
    await refusal({ LLM_BASE_URL: `${url}.` }, [], 'LLM_BASE_URL');
    await refusal({ LLM_BASE_URL: url, LLM_API_KEY: KEY, LLM_MODEL: 'fake-model-1' }, [], 'LLM_BASE_URL', KEY);
  });

  it('16. with a key: unknown provider, missing or bad base URL or model, bad format or allowance', async () => {
    const ok = { LLM_API_KEY: KEY, LLM_BASE_URL: 'https://inference.do-ai.run', LLM_MODEL: 'fake-model-1' };
    await refusal({ ...ok, LLM_PROVIDER: 'anthropic' }, [], 'LLM_PROVIDER', KEY);
    await refusal({ LLM_API_KEY: KEY, LLM_MODEL: 'fake-model-1' }, [], 'LLM_BASE_URL', KEY);
    await refusal({ LLM_API_KEY: KEY, LLM_BASE_URL: 'https://inference.do-ai.run' }, [], 'LLM_MODEL', KEY);
    await refusal({ ...ok, LLM_BASE_URL: 'https://inference.do-ai.run/v1' }, [], 'LLM_BASE_URL', KEY);
    await refusal({ ...ok, LLM_BASE_URL: 'http://inference.do-ai.run' }, [], 'LLM_BASE_URL', KEY);
    await refusal({ ...ok, LLM_RESPONSE_FORMAT: 'xml' }, [], 'LLM_RESPONSE_FORMAT', KEY);
    await refusal({ ...ok, LLM_REASONING_ALLOWANCE_TOKENS: '99999' }, [], 'LLM_REASONING_ALLOWANCE_TOKENS', KEY);
  });
});
