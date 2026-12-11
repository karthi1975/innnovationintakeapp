export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Commands behind `npm run local`, `local:reset`, `local:down` and `local:smoke` (scripts/local*.sh).
//   docker-check        exit 1 with the plain Docker message when the engine is not running
//   container-running   exit 0 when the DynamoDB Local container is up
//   up                  start the container if needed, wait for it, create the table if missing
//   ensure-table        create the table if missing, without touching Docker (a container started another way)
//   prepare             bootstrap the definitions and seed (idempotent)
//   reset               drop and recreate the table, clear .local/blobs, bootstrap and seed
//   down                stop the container (data stays in .local/dynamodb)
//   port-free <port>    exit 0 when nothing listens on 127.0.0.1:<port>
//   smoke-check [url]   call /api/me and /api/types with a persona header and assert the answers
import { rmSync } from 'node:fs';
import net from 'node:net';
import { pathToFileURL } from 'node:url';
import { dropTable, ensureTable } from '../adapters/dynamodb/tableAdmin.ts';
import { loadLocalConfig } from './config.ts';
import { buildLocalRuntime } from './deps.ts';
import { DOCKER_NOT_RUNNING_MESSAGE, REPO_ROOT, isContainerRunning, isDockerRunning, startDynamo, stopDynamo, waitForDynamo } from './docker.ts';
import { installNetworkGuard } from './networkGuard.ts';
import { runSeed } from './seed/index.ts';
import { seedClockStart } from './seed/steppedClock.ts';

const say = (line: string): void => console.log(line);

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
}

async function smokeCheck(base: string): Promise<void> {
  const problems: string[] = [];
  const call = async (path: string, persona?: string): Promise<{ status: number; json: unknown }> => {
    const res = await fetch(`${base}${path}`, { headers: persona ? { 'X-Local-Persona': persona } : {} });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const expect = (ok: boolean, what: string): void => {
    say(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (!ok) problems.push(what);
  };

  const none = await call('/api/me');
  expect(none.status === 401, 'GET /api/me without a persona is 401');
  const me = await call('/api/me', 'bea-lin');
  const meBody = me.json as { name?: string; roles?: string[]; capabilities?: unknown } | null;
  expect(me.status === 200 && meBody?.name === 'Bea Lin' && meBody.roles?.includes('ba') === true, 'GET /api/me as bea-lin is 200 with the BA role');
  expect(typeof meBody?.capabilities === 'object', 'GET /api/me includes capabilities');
  const types = await call('/api/types', 'sam-ortiz');
  const items = (types.json as { items?: { id: string; startable: boolean }[] } | null)?.items ?? [];
  expect(types.status === 200 && items.length === 4, 'GET /api/types lists four types');
  expect(items.find((t) => t.id === 'innovation')?.startable === true, 'Innovation can be started');
  expect(items.filter((t) => t.id !== 'innovation').every((t) => !t.startable) && items.length === 4, 'NPP, AI and EDW are listed as not startable');
  const people = await call('/api/local/personas');
  expect(people.status === 200, 'GET /api/local/personas is 200');
  if (problems.length > 0) throw new Error(`${problems.length} smoke check(s) failed`);
}

async function main(argv: string[]): Promise<number> {
  const [command, arg] = argv;
  const config = loadLocalConfig();

  switch (command) {
    case 'docker-check':
      if (await isDockerRunning()) return 0;
      console.error(DOCKER_NOT_RUNNING_MESSAGE);
      return 1;
    case 'container-running':
      return (await isContainerRunning()) ? 0 : 1;
    case 'port-free':
      return (await portFree(Number(arg))) ? 0 : 1;
    case 'smoke-check':
      installNetworkGuard([{ host: '127.0.0.1', port: config.port }]);
      await smokeCheck(arg ?? `http://${config.host}:${config.port}`);
      return 0;
    case 'down':
      if (!(await isDockerRunning())) return 0;
      await stopDynamo();
      say('The DynamoDB Local container is stopped. Your data is kept in .local/dynamodb.');
      return 0;
    case 'up':
    case 'ensure-table':
    case 'prepare':
    case 'reset': {
      installNetworkGuard([config.dynamoAllowed]);
      const runtime = buildLocalRuntime(config);
      if (command === 'up') {
        if (!(await isDockerRunning())) {
          console.error(DOCKER_NOT_RUNNING_MESSAGE);
          return 1;
        }
        const started = await startDynamo();
        say(started ? 'Started the DynamoDB Local container.' : 'The DynamoDB Local container is already running.');
        await waitForDynamo(runtime.admin);
        say((await ensureTable(runtime.admin, config.table)) ? `Created table ${config.table}.` : `Table ${config.table} exists.`);
        return 0;
      }
      if (command === 'ensure-table') {
        await waitForDynamo(runtime.admin, 15_000);
        say((await ensureTable(runtime.admin, config.table)) ? `Created table ${config.table}.` : `Table ${config.table} exists.`);
        return 0;
      }
      if (command === 'reset') {
        await dropTable(runtime.admin, config.table);
        rmSync(`${REPO_ROOT}.local/blobs`, { recursive: true, force: true });
        await ensureTable(runtime.admin, config.table);
        say(`Reset table ${config.table} and cleared .local/blobs.`);
      }
      // The sample data is dated a few weeks back from the real clock, so it reads as recent and never lies in the future.
      const report = await runSeed(runtime.deps, undefined, { clockStart: seedClockStart(runtime.deps.clock.now()) });
      const created = report.bootstrap.catalogCreated.length;
      const published = report.bootstrap.published.map((p) => `${p.typeId} v${p.version}`).join(', ') || 'none';
      say(`Definitions: ${created} catalog entries created, published: ${published}. Personas: ${report.personas}. Scenarios run: ${report.scenarios.length}${report.freshStore ? '' : ' (data already present, so none were added)'}.`);
      return 0;
    }
    default:
      console.error('usage: cli.ts <docker-check|container-running|up|ensure-table|prepare|reset|down|port-free <port>|smoke-check [url]>');
      return 2;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : 'That did not work.');
      process.exit(1);
    },
  );
}
