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
//   smoke-plan [--yes]  say what the smoke test will do at the normal address and ask first (exit 1 when not confirmed)
//   smoke-check [url]   walk the main path over HTTP against a running server (ARCH-local-mock L08); adds one request, never resets
import { rmSync } from 'node:fs';
import net from 'node:net';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { dropTable, ensureTable } from '../adapters/dynamodb/tableAdmin.ts';
import { loadLocalConfig } from './config.ts';
import { buildLocalRuntime } from './deps.ts';
import { DOCKER_NOT_RUNNING_MESSAGE, REPO_ROOT, isContainerRunning, isDockerRunning, startDynamo, stopDynamo, waitForDynamo } from './docker.ts';
import { describeProfile, outboundFor, prepareLocalLlm } from './llmWiring.ts';
import { endpointOf, installNetworkGuard } from './networkGuard.ts';
import { runSeed } from './seed/index.ts';
import { seedClockStart } from './seed/steppedClock.ts';
import { decideSmokeStart, smokePlan } from './smoke/consent.ts';
import { SmokeFailure } from './smoke/http.ts';
import { runSmoke } from './smoke/run.ts';

const say = (line: string): void => console.log(line);

/** The switches live in the running server's memory, which a separate reset command cannot reach (ARCH-local-mock 2.5). */
export const RESET_SWITCHES_NOTE = 'If the app is running, reload the page to see the new questions. The test switches are kept by the running server: press Turn all off in the test controls, or restart it.';

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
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
    case 'smoke-plan': {
      // Before anything is started or written: say what the smoke test will do to the app at the normal address, and ask.
      const address = `http://${config.host}:${config.port}`;
      for (const line of smokePlan(address)) say(line);
      const interactive = process.stdin.isTTY === true && process.stdout.isTTY === true;
      const decision = await decideSmokeStart({
        address,
        yes: argv.includes('--yes'),
        interactive,
        ask: async (question) => {
          const rl = createInterface({ input: process.stdin, output: process.stdout });
          try {
            return await rl.question(question);
          } finally {
            rl.close();
          }
        },
      });
      if (decision.go) return 0;
      console.error(decision.message);
      return 1;
    }
    case 'smoke-check': {
      const base = arg ?? `http://${config.host}:${config.port}`;
      const target = endpointOf(base);
      if (target.host !== '127.0.0.1' && target.host !== 'localhost') {
        console.error('The smoke test talks only to this machine. Give an address such as http://127.0.0.1:3001.');
        return 2;
      }
      // Nothing but the server under test may be reached: no AI endpoint, no other host.
      installNetworkGuard([target]);
      try {
        await runSmoke({ base, log: say });
        return 0;
      } catch (error) {
        console.error(error instanceof SmokeFailure ? error.message : 'The smoke test could not run. Is the local server running?');
        return 1;
      }
    }
    case 'down':
      if (!(await isDockerRunning())) return 0;
      await stopDynamo();
      say('The DynamoDB Local container is stopped. Your data is kept in .local/dynamodb.');
      return 0;
    case 'up':
    case 'ensure-table':
    case 'prepare':
    case 'reset': {
      // The profile is chosen as for the server (`LLM_API_KEY`, ARCH-hosted-test §2.1), so a bad setting stops here too. Setting up and
      // seeding make no AI call: the network guard here allows the database only, whatever the profile.
      const llm = await prepareLocalLlm({ embed: config.itrEmbed });
      installNetworkGuard(outboundFor(llm.profile, config.dynamoAllowed, false));
      const runtime = buildLocalRuntime(config, { embed: false, ...llm.options });
      if (command === 'reset') say(describeProfile(llm.profile));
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
        rmSync(config.blobRoot ?? `${REPO_ROOT}.local/blobs`, { recursive: true, force: true });
        await ensureTable(runtime.admin, config.table);
        say(`Reset table ${config.table} and cleared .local/blobs.`);
      }
      // The sample data is dated a few weeks back from the real clock, so it reads as recent and never lies in the future.
      const report = await runSeed(runtime.deps, undefined, { clockStart: seedClockStart(runtime.deps.clock.now()), sampleSetup: config.seedProfile === 'classic' && process.env['LOCAL_SAMPLE_SETUP'] !== 'off', profile: config.seedProfile, itrAi: config.itrAi, itrChecksAi: config.itrChecksAi, itrBrief: config.itrBrief, itrInsights: config.itrInsights, itrRoutingAi: config.itrRoutingAi });
      const created = report.bootstrap.catalogCreated.length;
      const published = report.bootstrap.published.map((p) => `${p.typeId} v${p.version}`).join(', ') || 'none';
      say(`Seed profile: ${config.seedProfile}.`);
      if (config.seedProfile === 'frontDoor') say(`AI-suggested routing answers: ${config.itrAi ? 'on' : 'off'}. AI checks before Send: ${config.itrChecksAi ? 'on' : 'off'}. Domain brief: ${config.itrBrief ? 'on' : 'off'}.`);
      if (config.seedProfile === 'frontDoor') say(`Combined insights: ${config.itrInsights ? 'on' : 'off'}`);
      if (config.seedProfile === 'frontDoor') say(`AI routing adds: ${config.itrRoutingAi ? 'on' : 'off'}`);
      say(`Definitions: ${created} catalog entries created, published: ${published}. Personas: ${report.personas}. Scenarios run: ${report.scenarios.length}${report.freshStore ? '' : ' (data already present, so none were added)'}.`);
      if (command === 'reset') say(RESET_SWITCHES_NOTE);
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
