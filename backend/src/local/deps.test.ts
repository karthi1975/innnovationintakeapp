import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_CHECK_ATTACHMENT_CONFIG } from '@intake/shared/api/attachments';
import type { LlmClient } from '@intake/shared/ports/index';
import { KEY_SECRET_NAME } from '../adapters/openai/OpenAiHipaaClient.ts';
import { MemoryItemTable } from '../../test/fakes/memoryItemTable.ts';
import { INNOVATION_DEFINITION, REQUEST_TYPE_CATALOG } from '@intake/shared/definitions/seed/index';
import { TableDefinitionRepository } from '../adapters/table/repositories/TableDefinitionRepository.ts';
import { SystemClock, UlidGenerator } from '../http/system.ts';
import { bootstrapDefinitions } from '../usecases/admin/bootstrap.ts';
import { assertRubricMayScore } from '../usecases/ai/staffTask.ts';
import { loadLocalConfig } from './config.ts';
import { createLocalControls, type LocalControls } from './controls/state.ts';
import { buildLocalRuntime } from './deps.ts';
import { createLocalServer, listen } from './server.ts';

const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  while (cleanup.length > 0) await cleanup.pop()!();
});

const guard = () => {
  const generate = vi.fn(async () => {
    throw new Error('the inner client must not be reached');
  });
  return { inner: { generate } satisfies LlmClient, calls: () => generate.mock.calls.length };
};

interface Body {
  jobId: string;
  status: string;
  view: { id: string };
  capabilities: Record<string, boolean>;
}

async function start(opts: { controls?: LocalControls; inner?: LlmClient; envFile?: string } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'local-deps-'));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const table = new MemoryItemTable();
  const controls = opts.controls ?? createLocalControls();
  const rt = buildLocalRuntime(loadLocalConfig({ LOCAL_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8125' }), {
    controls,
    table,
    blobRoot: dir,
    envFile: opts.envFile ?? join(dir, 'no-such.env'),
    ...(opts.inner ? { inner: opts.inner } : {}),
  });
  await bootstrapDefinitions({ definitions: rt.definitions, store: rt.definitions });
  const server: http.Server = createLocalServer({ deps: rt.deps, port: 0, blobs: rt.blobs, controls });
  await listen(server, 0);
  cleanup.push(() => new Promise<void>((r) => server.close(() => r())));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, body?: unknown, persona = 'sam-ortiz') => {
    const res = await fetch(`${base}${path}`, { method, headers: { 'X-Local-Persona': persona, 'content-type': 'application/json' }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: (await res.json()) as Body };
  };
  const draft = async () => (await call('POST', '/api/submissions', { typeId: 'innovation' })).body.view.id;
  return { rt, controls, call, draft, table };
}

const NARRATIVE = 'We want a tool that helps clinic staff book rooms faster, replacing the shared spreadsheet they use today.';

describe('local wiring: AI failure switch', () => {
  it.each([
    ['unavailable', 'unavailable'],
    ['rateLimited', 'rate_limited'],
    ['unusableOutput', 'invalid_output'],
    ['notConfigured', 'not_configured'],
  ] as const)('%s ends a prefill job with errorCode %s and makes no call to the real client', async (value, code) => {
    const g = guard();
    const w = await start({ inner: g.inner });
    w.controls.set('ai', value);
    const id = await w.draft();
    const job = await w.call('POST', `/api/submissions/${id}/ai-jobs`, { task: 'prefill', narrative: NARRATIVE });
    expect(job.status).toBe(202);
    await w.rt.queue.idle();
    const done = await w.call('GET', `/api/submissions/${id}/ai-jobs/${job.body.jobId}`);
    expect(done.body).toMatchObject({ status: 'failed', errorCode: code });
    expect(g.calls()).toBe(0);
  });

  it('times out ends the job with `timeout` at 95 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const g = guard();
    const w = await start({ inner: g.inner });
    w.controls.set('ai', 'timesOut');
    const id = await w.draft();
    const job = await w.call('POST', `/api/submissions/${id}/ai-jobs`, { task: 'prefill', narrative: NARRATIVE });
    const idle = w.rt.queue.idle();
    await vi.advanceTimersByTimeAsync(94_999);
    expect((await w.call('GET', `/api/submissions/${id}/ai-jobs/${job.body.jobId}`)).body.status).not.toBe('failed');
    await vi.advanceTimersByTimeAsync(1);
    await idle;
    expect((await w.call('GET', `/api/submissions/${id}/ai-jobs/${job.body.jobId}`)).body).toMatchObject({ status: 'failed', errorCode: 'timeout' });
    expect(g.calls()).toBe(0);
  });
});

describe('local wiring: capabilities', () => {
  it('Uploads off turns the /api/me capability false and refuses an upload start with the "not available" message', async () => {
    const w = await start();
    expect((await w.call('GET', '/api/me')).body.capabilities).toMatchObject({ attachmentsAvailable: true, scoringAvailable: true, phiWarning: true });
    w.controls.set('uploads', 'off');
    expect((await w.call('GET', '/api/me')).body.capabilities).toMatchObject({ attachmentsAvailable: false });
    const id = await w.draft();
    const r = await w.call('POST', `/api/submissions/${id}/attachments`, { filename: 'a.txt', contentType: 'text/plain', size: 5 });
    expect(r.status).toBe(503);
    expect(JSON.stringify(r.body)).toContain('switched off here');
    w.controls.reset();
    expect((await w.call('GET', '/api/me')).body.capabilities).toMatchObject({ attachmentsAvailable: true });
  });

  it('Scoring off makes a sample rubric fail with 409 RUBRIC_NOT_APPROVED; allowed lets it pass', async () => {
    const w = await start();
    expect(() => assertRubricMayScore(w.rt.deps, { status: 'sample' })).not.toThrow();
    w.controls.set('scoring', 'off');
    expect(() => assertRubricMayScore(w.rt.deps, { status: 'sample' })).toThrowError(expect.objectContaining({ code: 'RUBRIC_NOT_APPROVED' }));
  });
});

describe('local wiring: sample virus check', () => {
  it('uses scanning "external" with the sample check, and the virusCheck switch reaches it', async () => {
    const w = await start();
    expect(w.rt.deps.attachmentConfig).toBe(SAMPLE_CHECK_ATTACHMENT_CONFIG);
    expect(w.rt.deps.scanner).toBe(w.rt.scanner);
    w.controls.set('virusCheck', 'blockNext');
    expect(w.rt.scanner.switches.blockNext).toBe(true);
    w.controls.set('virusCheck', 'notAnswering');
    expect(w.rt.scanner.switches.notAnswering).toBe(true);
  });
});

describe('local wiring: the AI key', () => {
  it('is known as a yes or no only and is never logged or serialised', async () => {
    const secret = 'sk-test-' + 'not-a-real-key-123456';
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'info'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error'), vi.spyOn(console, 'debug')];
    const dir = await mkdtemp(join(tmpdir(), 'local-env-'));
    cleanup.push(() => rm(dir, { recursive: true, force: true }));
    const envFile = join(dir, '.env');
    await writeFile(envFile, `${KEY_SECRET_NAME}=${secret}\n`);
    const withKey = await start({ envFile });
    expect(withKey.rt.aiKeyFound).toBe(true);
    expect(typeof withKey.rt.aiKeyFound).toBe('boolean');
    expect((await start()).rt.aiKeyFound).toBe(false);
    // The ordinary request path logs metadata; none of it holds the key.
    await withKey.call('GET', '/api/me');
    const all = JSON.stringify(logs.flatMap((s) => s.mock.calls));
    expect(all).not.toContain(secret);
    expect(JSON.stringify(withKey.rt.deps, (_k, v) => (typeof v === 'function' ? undefined : v))).not.toContain(secret);
  });
});

describe('local wiring: approved sponsors', () => {
  it('serves the sponsor routes over the same table: an admin adds one, a submitter reads it, a submitter cannot add', async () => {
    const w = await start();
    const body = { name: 'Maria Gomez', email: 'maria.gomez@example.org', department: 'Surgery', title: 'Chief', active: true };
    expect((await w.call('POST', '/api/admin/sponsors', body)).status).toBe(403);
    expect((await w.call('POST', '/api/admin/sponsors', body, 'ada-park')).status).toBe(201);
    const list = await w.call('GET', '/api/sponsors');
    expect(list.status).toBe(200);
    expect((list.body as unknown as { items: { name: string }[] }).items.map((i) => i.name)).toEqual(['Maria Gomez']);
    expect((await w.call('GET', '/api/admin/sponsors')).status).toBe(403);
    expect(w.rt.deps.sponsors).toBeDefined();
    expect(w.rt.deps.settings).toBeDefined();
  });
});

describe('local wiring: a data reset reaches the running server', () => {
  it('serves the new question text after the table is wiped and seeded again, without rebuilding the deps', async () => {
    const w = await start();
    const helpOf = async () => {
      const res = await w.call('GET', '/api/types/innovation/definitions/1');
      expect(res.status).toBe(200);
      const def = (res.body as unknown as { definition: { questions: { id: string; help?: string }[] } }).definition;
      return def.questions.find((q) => q.id === 'basics.title')?.help;
    };
    const before = await helpOf();
    expect(before).toBeTruthy();

    // What `npm run local:reset` does from another process: drop the data and seed again, with changed text, as version 1.
    w.table.clear();
    const other = new TableDefinitionRepository(w.table, new SystemClock(), new UlidGenerator());
    const changed = { ...INNOVATION_DEFINITION, questions: INNOVATION_DEFINITION.questions.map((q) => (q.id === 'basics.title' ? { ...q, help: 'Why we ask: this text is new after the reset.' } : q)) };
    await bootstrapDefinitions({ definitions: other, store: other }, { catalog: REQUEST_TYPE_CATALOG, definitions: { [changed.typeId]: changed } });

    expect(await helpOf()).toBe('Why we ask: this text is new after the reset.');
  });
});

describe('the alternate model (ARCH ai-routing-adds ADR-RA13)', () => {
  const build = () => buildLocalRuntime(loadLocalConfig({ LOCAL_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8125' }), { table: new MemoryItemTable(), inner: guard().inner, envFile: '/no/such.env' });

  it('is unset by default, so a task that asks for it has no model to use', () => {
    vi.stubEnv('OPENAI_ALTERNATE_MODEL', '');
    expect(build().deps.alternateModel).toBeUndefined();
  });

  it('is the configured OPENAI_ALTERNATE_MODEL when one is set', () => {
    vi.stubEnv('OPENAI_ALTERNATE_MODEL', 'second-model-name');
    expect(build().deps.alternateModel).toBe('second-model-name');
  });
});

describe('the AI profile option (ARCH-hosted-test HT-1)', () => {
  const build = (llm?: { client: LlmClient; responseFormat: 'json_schema' | 'json_object'; keyFound: boolean; alternateModel?: string }) =>
    buildLocalRuntime(loadLocalConfig({ LOCAL_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8125' }), { table: new MemoryItemTable(), envFile: '/no/such.env', ...(llm ? { llm } : {}) });

  it('uses the given client, response format and key flag, and no alternate model from OPENAI_ALTERNATE_MODEL', () => {
    vi.stubEnv('OPENAI_ALTERNATE_MODEL', 'second-model-name');
    const rt = build({ client: guard().inner, responseFormat: 'json_object', keyFound: true });
    expect(rt.deps.aiResponseFormat).toBe('json_object');
    expect(rt.aiKeyFound).toBe(true);
    expect(rt.deps.alternateModel).toBeUndefined();
  });

  it('carries the University profile\'s alternate model when it names one', () => {
    expect(build({ client: guard().inner, responseFormat: 'json_schema', keyFound: false, alternateModel: 'alt-model' }).deps.alternateModel).toBe('alt-model');
  });

  it('without the option nothing changes: University format, key flag from the file', () => {
    vi.stubEnv('OPENAI_ALTERNATE_MODEL', '');
    const rt = build();
    expect(rt.deps.aiResponseFormat).toBe('json_schema');
    expect(rt.aiKeyFound).toBe(false);
  });
});
