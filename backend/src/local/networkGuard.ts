export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Network boundary (ARCH "Network boundary"): the local process may open outbound connections only
// to an allowlist. It patches `net.Socket.prototype.connect`, which every outbound TCP or TLS
// connection in Node goes through (the AWS SDK, `fetch`, `http.request`), and fails the socket
// for any other destination before a packet is sent.
import net from 'node:net';

export interface AllowedEndpoint {
  host: string;
  /** `'*'` allows every port of the host (the unit-test guard allows any local port). */
  port: number | '*';
}

export class NetworkGuardError extends Error {
  readonly destination: string;
  constructor(destination: string) {
    super(`Blocked outbound connection to ${destination}: it is not on the local allowlist.`);
    this.name = 'NetworkGuardError';
    this.destination = destination;
  }
}

/** The local DynamoDB endpoint, the only destination the API server needs today. */
export const DYNAMODB_LOCAL_ENDPOINT: AllowedEndpoint = { host: '127.0.0.1', port: 8000 };

/** The University HIPAA OpenAI endpoint: the only outbound destination besides the local database. */
export const OPENAI_LOCAL_ENDPOINT: AllowedEndpoint = { host: 'us.api.openai.com', port: 443 };

export function endpointOf(url: string): AllowedEndpoint {
  const u = new URL(url);
  return { host: u.hostname, port: Number(u.port || (u.protocol === 'https:' ? 443 : 80)) };
}

export function isAllowed(host: string | undefined, port: number | undefined, allow: readonly AllowedEndpoint[]): boolean {
  return host !== undefined && port !== undefined && allow.some((a) => a.host === host && (a.port === '*' || a.port === port));
}

interface Target {
  host?: string;
  port?: number;
  path?: string;
}

/** Reads the destination out of any of the forms `Socket.connect` accepts. */
function targetOf(args: unknown[]): Target {
  let first: unknown = args[0];
  if (Array.isArray(first)) first = first[0]; // already-normalised arguments
  if (typeof first === 'object' && first !== null) {
    const o = first as { host?: unknown; port?: unknown; path?: unknown };
    if (typeof o.path === 'string') return { path: o.path };
    return {
      host: typeof o.host === 'string' ? o.host : 'localhost',
      ...(o.port !== undefined ? { port: Number(o.port) } : {}),
    };
  }
  if (typeof first === 'number' || (typeof first === 'string' && /^\d+$/.test(first))) {
    return { host: typeof args[1] === 'string' ? args[1] : 'localhost', port: Number(first) };
  }
  if (typeof first === 'string') return { path: first };
  return {};
}

/** Installs the guard and returns a function that removes it. */
export function installNetworkGuard(allow: readonly AllowedEndpoint[]): () => void {
  const original = net.Socket.prototype.connect;
  const guarded = function (this: net.Socket, ...args: unknown[]): net.Socket {
    const t = targetOf(args);
    if (t.path === undefined && isAllowed(t.host, t.port, allow)) {
      return (original as (...a: unknown[]) => net.Socket).apply(this, args);
    }
    const destination = t.path !== undefined ? `socket ${t.path}` : `${t.host ?? 'unknown'}:${t.port ?? 'unknown'}`;
    queueMicrotask(() => this.destroy(new NetworkGuardError(destination)));
    return this;
  };
  net.Socket.prototype.connect = guarded as typeof net.Socket.prototype.connect;
  return () => {
    net.Socket.prototype.connect = original;
  };
}
