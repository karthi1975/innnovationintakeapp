export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The local API server (ARCH ADR-5): reads the route manifest, turns each request into an API
// Gateway-style event and calls `toHandler(route, localDeps)`, the same pipeline Lambda uses.
// It binds 127.0.0.1 only. `GET /api/local/personas` is local-only and not in the manifest.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { toHandler } from '../http/compose.ts';
import { matchRoute, pathExists } from '../http/match.ts';
import { errorResponse, notFound, payloadTooLarge } from '../http/responses.ts';
import { ROUTES } from '../http/routes.registry.ts';
import { ROUTE_MANIFEST, type ManifestEntry } from '../http/routes.manifest.ts';
import type { HandlerDeps, HttpEvent, HttpResult, Route } from '../http/types.ts';
import { handleBlobRequest } from './blob/blobRoutes.ts';
import type { DiskBlobStore } from './blob/DiskBlobStore.ts';
import { handleControlsRequest, handlePathsRequest, handleStatusRequest } from './controls/routes.ts';
import { createLocalControls, type LocalControls } from './controls/state.ts';
import { loadLocalConfig, type SeedProfile } from './config.ts';
import { buildLocalRuntime } from './deps.ts';
import { describeProfile, outboundFor, prepareLocalLlm } from './llmWiring.ts';
import { installNetworkGuard } from './networkGuard.ts';
import { personaListing } from './personas.ts';

const MAX_BODY_BYTES = 1_000_000;
const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

export interface LocalServerOptions {
  deps: HandlerDeps;
  host?: '127.0.0.1';
  port: number;
  manifest?: readonly ManifestEntry[];
  routes?: readonly Route[];
  /** Serves the signed upload and download URLs of attachments (`/local-blobs/*`); local only. */
  blobs?: DiskBlobStore;
  /** The in-memory test switches behind `/api/local/controls`; a fresh all-off set when omitted. */
  controls?: LocalControls;
  /** Whether the AI key was found, as a yes or no for `/api/local/status`. Default: no. The key itself never reaches the server object. */
  aiKeyFound?: boolean;
  /** Which people and which path list to offer. Default `classic` (today's lists); the local CLI passes the configured profile. */
  profile?: SeedProfile;
  /** The `Host` values answered (DNS-rebinding guard), compared without case and without `:port`. Default: this machine only. The hosted site passes its public domain. */
  allowedHosts?: ReadonlySet<string>;
}

function readBody(req: IncomingMessage): Promise<string | 'too-large'> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        resolve('too-large');
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, result: HttpResult): void {
  res.writeHead(result.statusCode, result.headers);
  res.end(result.body);
}

/** The request pipeline of the local server as a listener, so the hosted server can run it behind its own gate. */
export function createLocalRequestListener(options: LocalServerOptions): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const manifest = options.manifest ?? ROUTE_MANIFEST;
  const routes = options.routes ?? ROUTES;
  const controls = options.controls ?? createLocalControls();
  const handlers = new Map(
    manifest.map((entry) => {
      const route = routes.find((r) => r.id === entry.id);
      if (!route) throw new Error(`manifest route "${entry.id}" has no route object`);
      return [entry.id, toHandler(route, options.deps, entry)] as const;
    }),
  );

  const allowedHosts = options.allowedHosts ?? ALLOWED_HOSTS;
  return async (req, res) => {
    try {
      // Refuse requests whose Host is not this machine (DNS-rebinding guard).
      const hostName = (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
      if (!allowedHosts.has(hostName)) return send(res, errorResponse('FORBIDDEN', 'This server answers only on this machine.'));

      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const method = (req.method ?? 'GET').toUpperCase();

      if (method === 'GET' && url.pathname === '/api/local/personas') {
        return send(res, { statusCode: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, body: JSON.stringify({ items: personaListing(options.profile) }) });
      }

      if (url.pathname.startsWith('/api/local/controls')) {
        const requestHeaders: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(req.headers)) requestHeaders[k] = Array.isArray(v) ? v.join(', ') : v;
        const result = await handleControlsRequest(controls, options.deps.authenticator, method, url.pathname, requestHeaders, () => readBody(req));
        if (result) return send(res, result);
      }

      if (url.pathname === '/api/local/status') {
        const requestHeaders: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(req.headers)) requestHeaders[k] = Array.isArray(v) ? v.join(', ') : v;
        const result = await handleStatusRequest(options.deps, options.aiKeyFound ?? false, method, url.pathname, requestHeaders);
        if (result) return send(res, result);
      }

      if (url.pathname === '/api/local/paths') {
        const requestHeaders: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(req.headers)) requestHeaders[k] = Array.isArray(v) ? v.join(', ') : v;
        const result = await handlePathsRequest(options.deps, options.profile ?? 'classic', method, url.pathname, requestHeaders);
        if (result) return send(res, result);
      }

      if (options.blobs && (await handleBlobRequest(options.blobs, req, res, url))) return;

      const match = matchRoute(manifest, method, url.pathname);
      if (!match) {
        return send(res, pathExists(manifest, url.pathname) ? errorResponse('NOT_FOUND', 'That method is not available here.') : notFound());
      }
      const body = method === 'GET' ? null : await readBody(req);
      if (body === 'too-large') return send(res, payloadTooLarge('The request is too large.'));

      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) headers[k] = Array.isArray(v) ? v.join(', ') : v;
      const event: HttpEvent = {
        httpMethod: method,
        path: url.pathname,
        headers,
        queryStringParameters: Object.fromEntries(url.searchParams),
        pathParameters: match.params,
        body,
      };
      const handler = handlers.get(match.entry.id);
      if (!handler) return send(res, notFound());
      return send(res, await handler(event));
    } catch {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'INTERNAL', message: 'Something went wrong on our side. Try again.' } }));
    }
  };
}

export function createLocalServer(options: LocalServerOptions): Server {
  const listener = createLocalRequestListener(options);
  return createServer((req, res) => void listener(req, res));
}

export function listen(server: Server, port: number, host: '127.0.0.1' = '127.0.0.1'): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
}

async function main(): Promise<void> {
  const config = loadLocalConfig();
  // `LLM_API_KEY` set: the OpenAI-compatible profile; not set: the University endpoint (ARCH-hosted-test §2.1).
  const llm = await prepareLocalLlm({ embed: config.itrEmbed });
  // Only the local DynamoDB endpoint and the active profile's one AI host may be reached (ARCH "Network boundary", §7.6).
  installNetworkGuard(outboundFor(llm.profile, config.dynamoAllowed, true));
  console.log(describeProfile(llm.profile));
  const { deps, blobs, controls, scanner, aiKeyFound } = buildLocalRuntime(config, { embed: config.itrEmbed, ...llm.options });
  const server = createLocalServer({ deps, port: config.port, blobs, controls, aiKeyFound, profile: config.seedProfile });
  await listen(server, config.port, config.host);
  console.log(`Local API listening on http://${config.host}:${config.port} (table ${config.table} at ${config.dynamoEndpoint})`);
  const stop = (): void => {
    void scanner.idle().finally(() => server.close(() => process.exit(0)));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'The local server could not start.');
    process.exit(1);
  });
}
