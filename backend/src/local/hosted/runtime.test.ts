import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { MemoryItemTable } from '../../../test/fakes/memoryItemTable.ts';
import { MIN_SCRYPT, formatUserEntry, hashPassword } from './gate/accounts.ts';
import { loadHostedConfig, type HostedConfig } from './config.ts';
import { buildHostedRuntime } from './runtime.ts';

let dir = '';
let repo = '';
let config: HostedConfig;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'intake-hosted-rt-'));
  repo = mkdtempSync(join(tmpdir(), 'intake-hosted-rt-repo-'));
  const { mkdirSync, writeFileSync } = await import('node:fs');
  mkdirSync(join(repo, 'frontend', 'dist-hosted'), { recursive: true });
  writeFileSync(join(repo, 'frontend', 'dist-hosted', 'index.html'), 'x');
  config = await loadHostedConfig(
    {
      HOSTED_TEST_MODE: 'on', PORT: '8080', HOSTED_PUBLIC_DOMAIN: 'intake-test.example.org', HOSTED_AI_DAILY_CAP: '2',
      HOSTED_USERS: formatUserEntry('alice', await hashPassword('fake-alice-pass-1234', MIN_SCRYPT)),
      HOSTED_SESSION_SECRET: 'fake-session-secret-0123456789abcdef-xyz', HOSTED_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8000', HOSTED_DATA_DIR: dir,
    },
    { repoRoot: repo },
  );
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(repo, { recursive: true, force: true });
});

const REQUEST = {} as LlmRequest;

describe('buildHostedRuntime', () => {
  it('with no key the AI is off: a call fails not_configured and the key flag is false', async () => {
    const rt = buildHostedRuntime(config, { table: new MemoryItemTable(), now: () => Date.now() });
    expect(rt.aiKeyFound).toBe(false);
    await expect(rt.deps.llm.generate(REQUEST)).rejects.toMatchObject({ errorCode: 'not_configured' });
    expect(rt.config.table).toBe('innovation-intake-hosted-main');
    expect(rt.blobs).toBeDefined();
  });

  it('the daily cap counts calls to the AI client: the call after the cap is rate_limited with no inner call', async () => {
    let inner = 0;
    const fake: LlmClient = { generate: async (): Promise<LlmResponse> => (inner++, { json: {}, model: 'm', usage: { inputTokens: 0, outputTokens: 0 }, latencyMs: 1 }) };
    const rt = buildHostedRuntime(config, { table: new MemoryItemTable(), now: () => Date.parse('2026-12-18T10:00:00Z'), llmClient: fake });
    await rt.deps.llm.generate(REQUEST);
    await rt.deps.llm.generate(REQUEST);
    await expect(rt.deps.llm.generate(REQUEST)).rejects.toMatchObject({ errorCode: 'rate_limited' });
    expect(inner).toBe(2);
  });

  it('never asks for embeddings', async () => {
    const rt = buildHostedRuntime(config, { table: new MemoryItemTable(), now: () => Date.now() });
    expect(rt.deps.retrieval?.embed).toBe(false);
  });
});
