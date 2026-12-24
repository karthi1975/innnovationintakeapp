export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The hosted test server (ARCH-hosted-test §3, as amended by D-87): one process that serves the built web pages, the sign-in routes and
// the existing local API pipeline, behind the access gate. Start it with `npm run start:hosted` and `HOSTED_TEST_MODE=on`.
//
// Request order: security headers; health check (any host); host check; robots; the three `/access/*` routes; the gate for `/api/*`
// and `/local-blobs/*` (no valid cookie: 401); the test switches are read-only; the local pipeline; the web pages. The web pages and
// the sign-in page (part of the same build) need no cookie: they hold no data. Every data route does.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { rmSync, mkdirSync } from 'node:fs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dropTable, ensureTable } from '../../adapters/dynamodb/tableAdmin.ts';
import { waitForDynamo } from '../docker.ts';
import { createLocalRequestListener, type LocalServerOptions } from '../server.ts';
import { installNetworkGuard } from '../networkGuard.ts';
import { outboundFor } from '../llmWiring.ts';
import { HostedConfigError, loadHostedConfig, startLines, type HostedConfig } from './config.ts';
import { createAccessGate, type GateEvent } from './gate/gate.ts';
import { buildHostedRuntime } from './runtime.ts';
import { settleLostJobsEverywhere } from '../../usecases/ai/lostJob.ts';
import { prepareHostedData } from './startup.ts';
import { applyBaseHeaders } from './web/headers.ts';
import { serveStatic } from './web/static.ts';

export interface HostedServerOptions {
  /** What the local pipeline needs (deps, blobs, controls, aiKeyFound, profile). `allowedHosts` is set here. */
  local: Omit<LocalServerOptions, 'allowedHosts' | 'port'>;
  config: Pick<HostedConfig, 'publicDomain' | 'staticRoot' | 'users' | 'sessionSecret' | 'sessionMinutes'>;
  /** Epoch milliseconds. Default `Date.now`. */
  now?: () => number;
  log?: (event: GateEvent) => void;
}

const json = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

const isDataPath = (pathname: string): boolean => pathname.startsWith('/api/') || pathname === '/api' || pathname.startsWith('/local-blobs/');

export function createHostedServer(options: HostedServerOptions): Server {
  const { config } = options;
  const now = options.now ?? Date.now;
  const gate = createAccessGate({
    users: config.users,
    secret: config.sessionSecret,
    sessionMinutes: config.sessionMinutes,
    now,
    log: options.log ?? ((event) => console.log(JSON.stringify(event))),
  });
  const domain = config.publicDomain.toLowerCase();
  const local = createLocalRequestListener({ ...options.local, port: 0, allowedHosts: new Set([domain]) });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const method = (req.method ?? 'GET').toUpperCase();
    applyBaseHeaders(res, path);

    if ((method === 'GET' || method === 'HEAD') && path === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      return void res.end(method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
    }
    const host = (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
    if (host !== domain) return json(res, 403, { error: { code: 'FORBIDDEN', message: 'This server does not answer on that address.' } });

    if ((method === 'GET' || method === 'HEAD') && path === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
      return void res.end(method === 'HEAD' ? undefined : 'User-agent: *\nDisallow: /\n');
    }
    if (await gate.handle(req, res, url)) return;

    if (isDataPath(path)) {
      if (gate.sessionOf(req) === null) {
        req.resume();
        return json(res, 401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in to the test site first.' } });
      }
      // The switches are global to the server, so one tester's fault switch would break the site for everyone: read-only here.
      if (path.startsWith('/api/local/controls') && (method === 'PUT' || method === 'DELETE')) {
        req.resume();
        return json(res, 404, { error: { code: 'NOT_FOUND', message: 'Test switches are not available on the shared test site.' } });
      }
      return local(req, res);
    }

    if (!(await serveStatic(req, res, url, { root: config.staticRoot }))) {
      req.resume();
      json(res, 404, { error: { code: 'NOT_FOUND', message: 'Not found.' } });
    }
  }

  return createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) json(res, 500, { error: { code: 'INTERNAL', message: 'Something went wrong on our side. Try again.' } });
      else res.end();
    });
  });
}

function listenOn(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
}

async function main(): Promise<void> {
  const config = await loadHostedConfig(process.env);
  // Only the database and, with a key, the one AI host may be reached (ARCH-hosted-test §7.6).
  installNetworkGuard(config.llm !== null ? outboundFor(config.llm, config.dynamoAllowed, true) : [config.dynamoAllowed]);
  for (const line of startLines(config)) console.log(line);
  const runtime = buildHostedRuntime(config, { now: Date.now });
  await waitForDynamo(runtime.admin, 120_000);
  const blobRoot = config.blobRoot;
  await prepareHostedData({
    table: runtime.table,
    deps: runtime.deps,
    ensureTable: () => ensureTable(runtime.admin, config.table),
    dropTable: () => dropTable(runtime.admin, config.table),
    clearBlobs: () => {
      // Only the `blobs` folder inside the app disk is ever emptied.
      if (basename(blobRoot) === 'blobs') {
        rmSync(blobRoot, { recursive: true, force: true });
        mkdirSync(blobRoot, { recursive: true });
      }
    },
    seedProfile: config.seedProfile,
    itr: config.itr,
    ...(config.resetStamp !== undefined ? { resetStamp: config.resetStamp } : {}),
    now: () => new Date().toISOString(),
    say: (line) => console.log(line),
  });
  // This is one process with one in-memory queue, so every AI job still queued or running was lost in the restart that just happened:
  // they all end as failed and give up the request text they held. It has a time limit and never blocks the start.
  try {
    const settled = await settleLostJobsEverywhere(runtime.deps, { all: true, timeLimitMs: 20_000 });
    if (settled > 0) console.log(`Ended ${settled} AI job${settled === 1 ? '' : 's'} lost in the last restart.`);
  } catch {
    console.log('Could not check for AI jobs lost in the last restart; they are ended when their request is next read.');
  }
  const server = createHostedServer({
    local: { deps: runtime.deps, blobs: runtime.blobs, controls: runtime.controls, aiKeyFound: runtime.aiKeyFound, profile: config.seedProfile },
    config,
  });
  await listenOn(server, config.port, '::');
  console.log(`Hosted test site listening on port ${config.port} (table ${config.table}, ${config.users.size} accounts, sessions last ${config.sessionMinutes} minutes).`);
  const stop = (): void => {
    void runtime.scanner.idle().finally(() => server.close(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof HostedConfigError || (error instanceof Error && error.message === 'DynamoDB Local did not answer in time.') ? error.message : 'The hosted test site could not start.');
    process.exit(1);
  });
}
