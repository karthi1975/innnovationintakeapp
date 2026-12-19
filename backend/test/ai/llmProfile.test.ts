import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmbeddingClient, LlmClient, LlmRequest, SecretProvider } from '@intake/shared/ports/index';
import { LlmError } from '@intake/shared/ports/errors';
import { DisabledEmbeddingClient, DisabledLlmClient } from '../../src/adapters/llm/disabled.ts';
import {
  EMBEDDINGS_REFUSAL,
  LlmProfileError,
  SHELL_KEY_MESSAGE,
  assertEmbeddingsAllowed,
  createLlmClient,
  describeProfile,
  embeddingClientOverride,
  selectEvalProfile,
  selectLlmProfile,
} from '../../src/adapters/llm/llmProfile.ts';
import { OpenAiCompatibleClient } from '../../src/adapters/openai/OpenAiCompatibleClient.ts';
import { OpenAiHipaaClient } from '../../src/adapters/openai/OpenAiHipaaClient.ts';
import { IDEAL, ScriptedRoutingAddsClient } from '../../src/ai/evals/routingAdds/scripted.ts';
import { runRoutingAddsCli } from '../../src/ai/evals/routingAdds/cli.ts';
import { loadLocalConfig } from '../../src/local/config.ts';
import { aiEndpointOf, outboundFor, prepareLocalLlm } from '../../src/local/llmWiring.ts';
import { DYNAMODB_LOCAL_ENDPOINT, installNetworkGuard, isAllowed, NetworkGuardError, OPENAI_LOCAL_ENDPOINT } from '../../src/local/networkGuard.ts';

// Obviously fake. The markers let the leak checks find them in anything printed or logged.
const NEW_KEY = 'sk-test-NEWKEYMARK-0000000000000000';
const OLD_KEY = 'sk-test-UNIVKEYMARK-000000000000000';
const SETTINGS = { LLM_BASE_URL: 'https://inference.do-ai.run', LLM_MODEL: 'openai-gpt-oss-120b' };

/** A fake `.env`: a provider holding exactly these names. */
const dotenv = (values: Record<string, string>): SecretProvider => ({ get: async (name) => values[name] ?? null });

let uninstall: (() => void) | undefined;
const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  uninstall?.();
  uninstall = undefined;
  vi.restoreAllMocks();
  while (cleanup.length > 0) await cleanup.pop()!();
});

describe('profile chosen by the presence of LLM_API_KEY', () => {
  it('no key: the University profile with today\'s settings, key flag from OPEN_AI_API_KEY', async () => {
    const withKey = await selectLlmProfile({ env: {}, secrets: dotenv({ OPEN_AI_API_KEY: OLD_KEY, ...SETTINGS }) });
    expect(withKey).toEqual({ kind: 'university', baseUrl: 'https://us.api.openai.com/v1', host: 'us.api.openai.com', model: 'gpt-4o', responseFormat: 'json_schema', keyFound: true });
    const without = await selectLlmProfile({ env: { OPENAI_MODEL: 'gpt-4o-mini', OPENAI_ALTERNATE_MODEL: 'alt' }, secrets: dotenv({}) });
    expect(without).toMatchObject({ kind: 'university', model: 'gpt-4o-mini', alternateModel: 'alt', keyFound: false });
    // LLM_* settings alone do nothing without the key.
    expect((await selectLlmProfile({ env: SETTINGS, secrets: dotenv({}) })).kind).toBe('university');
  });

  it('an empty or unusable LLM_API_KEY counts as not set', async () => {
    for (const bad of ['', '  ', 'has space']) expect((await selectLlmProfile({ env: {}, secrets: dotenv({ LLM_API_KEY: bad, ...SETTINGS }) })).kind).toBe('university');
  });

  it('key set: the compatible profile from LLM_* settings', async () => {
    const p = await selectLlmProfile({ env: {}, secrets: dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS }) });
    expect(p).toEqual({ kind: 'openaiCompatible', baseUrl: 'https://inference.do-ai.run', host: 'inference.do-ai.run', model: 'openai-gpt-oss-120b', responseFormat: 'json_schema', reasoningAllowanceTokens: 4096, keyFound: true });
  });

  it('shell settings override .env settings', async () => {
    const p = await selectLlmProfile({ env: { LLM_MODEL: 'shell-model', LLM_RESPONSE_FORMAT: 'json_object', LLM_REASONING_ALLOWANCE_TOKENS: '100' }, secrets: dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS, LLM_RESPONSE_FORMAT: 'json_schema' }) });
    expect(p).toMatchObject({ kind: 'openaiCompatible', model: 'shell-model', responseFormat: 'json_object', reasoningAllowanceTokens: 100 });
  });

  it('LLM_API_KEY in the shell is refused with the plain message, without echoing it', async () => {
    const error = await selectLlmProfile({ env: { LLM_API_KEY: NEW_KEY }, secrets: dotenv(SETTINGS) }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmProfileError);
    expect((error as Error).message).toBe(SHELL_KEY_MESSAGE);
    expect((error as Error).message).not.toContain('NEWKEYMARK');
  });

  it('with the key set, a missing or bad LLM_BASE_URL or LLM_MODEL is refused', async () => {
    const bad: Record<string, string>[] = [{ LLM_MODEL: SETTINGS.LLM_MODEL }, { LLM_BASE_URL: SETTINGS.LLM_BASE_URL }, { ...SETTINGS, LLM_BASE_URL: 'https://inference.do-ai.run/v1' }, { ...SETTINGS, LLM_BASE_URL: 'https://us.api.openai.com' }];
    for (const values of bad) {
      const error = await selectLlmProfile({ env: {}, secrets: dotenv({ LLM_API_KEY: NEW_KEY, ...values }) }).catch((e: unknown) => e);
      expect(error, JSON.stringify(values)).toBeInstanceOf(LlmProfileError);
      expect((error as Error).message).not.toContain('NEWKEYMARK');
    }
  });

  it('the University settings error still comes out as before when there is no key', async () => {
    await expect(selectLlmProfile({ env: { OPENAI_BASE_URL: 'https://api.openai.com/v1' }, secrets: dotenv({}) })).rejects.not.toBeInstanceOf(LlmProfileError);
  });

  it('createLlmClient builds the client that belongs to the profile', async () => {
    const secrets = dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS });
    expect(createLlmClient(await selectLlmProfile({ env: {}, secrets }), secrets)).toBeInstanceOf(OpenAiCompatibleClient);
    expect(createLlmClient(await selectLlmProfile({ env: {}, secrets: dotenv({}) }), dotenv({}))).toBeInstanceOf(OpenAiHipaaClient);
  });

  it('prepareLocalLlm reads a .env file: key present gives the compatible profile and no embeddings, absent gives the University one', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'llm-profile-'));
    cleanup.push(() => rm(dir, { recursive: true, force: true }));
    const withKey = join(dir, 'with.env');
    await writeFile(withKey, `LLM_BASE_URL=${SETTINGS.LLM_BASE_URL}\nLLM_MODEL=${SETTINGS.LLM_MODEL}\nLLM_API_KEY=${NEW_KEY}\nOPEN_AI_API_KEY=${OLD_KEY}\n`);
    const a = await prepareLocalLlm({ env: {}, envFile: withKey, embed: false });
    expect(a.profile.kind).toBe('openaiCompatible');
    expect(a.options.innerEmbeddings).toBeInstanceOf(DisabledEmbeddingClient);
    expect(a.options.llm).toMatchObject({ responseFormat: 'json_schema', keyFound: true });
    const without = join(dir, 'without.env');
    await writeFile(without, `OPEN_AI_API_KEY=${OLD_KEY}\n`);
    const b = await prepareLocalLlm({ env: {}, envFile: without, embed: false });
    expect(b.profile).toMatchObject({ kind: 'university', keyFound: true });
    expect(b.options.innerEmbeddings).toBeUndefined();
    const missing = await prepareLocalLlm({ env: {}, envFile: join(dir, 'none.env'), embed: false });
    expect(missing.profile).toMatchObject({ kind: 'university', keyFound: false });
    // The embedding switch with the compatible profile is refused, in plain words.
    await expect(prepareLocalLlm({ env: {}, envFile: withKey, embed: true })).rejects.toThrow(EMBEDDINGS_REFUSAL);
    await expect(prepareLocalLlm({ env: {}, envFile: without, embed: true })).resolves.toBeDefined();
  });

  it('the compatible profile has no embeddings: the disabled client fails not_configured and calls nothing', async () => {
    const real = globalThis.fetch;
    const spy = vi.fn(async () => {
      throw new Error('network');
    });
    globalThis.fetch = spy as unknown as typeof fetch;
    try {
      await expect((new DisabledEmbeddingClient() as EmbeddingClient).embed({ input: 'x' } as never)).rejects.toMatchObject({ errorCode: 'not_configured' });
      const request: LlmRequest = { task: 'prefill', promptVersion: 'prefill@1', messages: [], jsonSchema: {}, mode: 'json_schema' };
      await expect((new DisabledLlmClient() as LlmClient).generate(request)).rejects.toBeInstanceOf(LlmError);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = real;
    }
  });

  it('assertEmbeddingsAllowed refuses only the compatible profile with the switch on', async () => {
    const compat = await selectLlmProfile({ env: {}, secrets: dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS }) });
    const univ = await selectLlmProfile({ env: {}, secrets: dotenv({}) });
    expect(() => assertEmbeddingsAllowed(compat, true)).toThrow(/Embeddings are not available with LLM_API_KEY set/);
    expect(() => assertEmbeddingsAllowed(compat, false)).not.toThrow();
    expect(() => assertEmbeddingsAllowed(univ, true)).not.toThrow();
    expect(embeddingClientOverride(univ)).toBeUndefined();
  });
});

describe('the line printed for the provider', () => {
  it('names host, model, format and whether a key is set, and never the key', async () => {
    const compat = await selectLlmProfile({ env: {}, secrets: dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS }) });
    expect(describeProfile(compat)).toBe('AI provider: OpenAI-compatible service at inference.do-ai.run, model openai-gpt-oss-120b, response format json_schema. Key set: yes.');
    const univ = await selectLlmProfile({ env: {}, secrets: dotenv({}) });
    expect(describeProfile(univ)).toBe('AI provider: University endpoint at us.api.openai.com, model gpt-4o, response format json_schema. Key set: no.');
    for (const p of [compat, univ]) expect(JSON.stringify(describeProfile(p))).not.toMatch(/KEYMARK|sk-test/);
  });
});

describe('the outbound network guard allows the database and exactly the active AI host', () => {
  it('lists, per profile (local rows of ARCH-hosted-test 7.6)', async () => {
    const config = loadLocalConfig({});
    const compat = await selectLlmProfile({ env: {}, secrets: dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS }) });
    const univ = await selectLlmProfile({ env: {}, secrets: dotenv({}) });
    expect(aiEndpointOf(univ)).toEqual(OPENAI_LOCAL_ENDPOINT);
    expect(outboundFor(univ, config.dynamoAllowed, true)).toEqual([DYNAMODB_LOCAL_ENDPOINT, { host: 'us.api.openai.com', port: 443 }]);
    expect(outboundFor(compat, config.dynamoAllowed, true)).toEqual([DYNAMODB_LOCAL_ENDPOINT, { host: 'inference.do-ai.run', port: 443 }]);
    // setup, reset and reindex without the switch: the database only, whatever the profile
    expect(outboundFor(compat, config.dynamoAllowed, false)).toEqual([DYNAMODB_LOCAL_ENDPOINT]);
    expect(outboundFor(univ, config.dynamoAllowed, false)).toEqual([DYNAMODB_LOCAL_ENDPOINT]);
    const allow = outboundFor(compat, config.dynamoAllowed, true);
    expect(isAllowed('inference.do-ai.run', 443, allow)).toBe(true);
    for (const [host, port] of [['us.api.openai.com', 443], ['inference.do-ai.run', 80], ['inference.do-ai.run.evil.com', 443], ['api.openai.com', 443]] as const) expect(isAllowed(host, port, allow), `${host}:${port}`).toBe(false);
  });

  it('under the compatible profile a real connection attempt to the University host is blocked before any packet', async () => {
    const compat = await selectLlmProfile({ env: {}, secrets: dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS }) });
    uninstall = installNetworkGuard(outboundFor(compat, loadLocalConfig({}).dynamoAllowed, true));
    const error = await new Promise<unknown>((resolve) => {
      const socket = net.connect({ host: 'us.api.openai.com', port: 443 });
      socket.once('error', resolve);
      socket.once('connect', () => {
        socket.destroy();
        resolve(undefined);
      });
    });
    expect(error).toBeInstanceOf(NetworkGuardError);
  });
});

describe('the evaluation command with LLM_API_KEY', () => {
  const run = async (argv: string[], secrets: SecretProvider, env: Record<string, string> = {}) => {
    const out: string[] = [];
    const made: unknown[] = [];
    const logs: unknown[][] = [];
    for (const m of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a));
    const code = await runRoutingAddsCli({
      argv,
      env,
      secrets,
      makeClient: (profile) => {
        made.push(profile);
        return new ScriptedRoutingAddsClient(IDEAL);
      },
      print: (l) => out.push(l),
    });
    return { code, out, text: out.join('\n'), made, logs };
  };

  it('with the key, makeClient gets the compatible profile, the provider line comes first, and the key is never printed or logged', async () => {
    const r = await run(['--real-endpoint-yes'], dotenv({ LLM_API_KEY: NEW_KEY, OPEN_AI_API_KEY: OLD_KEY, ...SETTINGS }));
    expect(r.code).toBe(0);
    expect(r.made).toHaveLength(1);
    expect(r.made[0]).toMatchObject({ kind: 'openaiCompatible', host: 'inference.do-ai.run', model: 'openai-gpt-oss-120b' });
    expect(r.out[0]).toBe('AI provider: OpenAI-compatible service at inference.do-ai.run, model openai-gpt-oss-120b, response format json_schema. Key set: yes.');
    expect(r.text).toContain('Model: openai-gpt-oss-120b.');
    expect(r.text + JSON.stringify(r.logs)).not.toMatch(/NEWKEYMARK|UNIVKEYMARK|sk-test/);
  });

  it('without the key, makeClient gets the University profile as before', async () => {
    const r = await run(['--real-endpoint-yes'], dotenv({ OPEN_AI_API_KEY: OLD_KEY }));
    expect(r.made[0]).toMatchObject({ kind: 'university', baseUrl: 'https://us.api.openai.com/v1', model: 'gpt-4o' });
    expect(r.out[0]).toBe('AI provider: University endpoint at us.api.openai.com, model gpt-4o, response format json_schema. Key set: yes.');
    expect(r.text).not.toMatch(/KEYMARK/);
  });

  it('refuses without calling makeClient: a key in the shell, a bad setting, the alternate model on the compatible profile', async () => {
    const shell = await run(['--real-endpoint-yes'], dotenv({ ...SETTINGS }), { LLM_API_KEY: NEW_KEY });
    expect(shell.code).toBe(2);
    expect(shell.text).toContain(SHELL_KEY_MESSAGE);
    expect(shell.text).not.toContain('NEWKEYMARK');
    const bad = await run(['--real-endpoint-yes'], dotenv({ LLM_API_KEY: NEW_KEY, LLM_MODEL: SETTINGS.LLM_MODEL }));
    expect(bad.code).toBe(2);
    expect(bad.text).toMatch(/LLM_BASE_URL/);
    const alt = await run(['--real-endpoint-yes', '--setting', 'alternate'], dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS }));
    expect(alt.code).toBe(2);
    expect(alt.text).toContain('The OpenAI-compatible profile has one model; run with the default setting.');
    for (const r of [shell, bad, alt]) expect(r.made).toEqual([]);
  });

  it('selectEvalProfile keeps the University refusal words when the key is missing', async () => {
    const out: string[] = [];
    expect(await selectEvalProfile({ env: {}, secrets: dotenv({}), print: (l) => out.push(l) })).toBeNull();
    expect(out).toEqual(['Refused: OPEN_AI_API_KEY is not set. Run: npm run local:secrets. Nothing was sent.']);
  });

  it('the scripted run (no flag) never selects a profile and prints no provider line', async () => {
    const r = await run([], dotenv({ LLM_API_KEY: NEW_KEY, ...SETTINGS }));
    expect(r.code).toBe(0);
    expect(r.made).toEqual([]);
    expect(r.text).not.toContain('AI provider:');
  });
});
