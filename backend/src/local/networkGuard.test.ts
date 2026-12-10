import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { DYNAMODB_LOCAL_ENDPOINT, NetworkGuardError, endpointOf, installNetworkGuard, isAllowed } from './networkGuard.ts';

let uninstall: (() => void) | undefined;
const servers: http.Server[] = [];
afterEach(async () => {
  uninstall?.();
  uninstall = undefined;
  await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(r))));
});

async function localServer(): Promise<number> {
  const s = http.createServer((_, res) => res.end('hello'));
  servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return (s.address() as AddressInfo).port;
}

function connectError(options: net.NetConnectOpts): Promise<Error | null> {
  return new Promise((resolve) => {
    const socket = net.connect(options);
    socket.once('error', (e) => resolve(e));
    socket.once('connect', () => {
      socket.destroy();
      resolve(null);
    });
  });
}

describe('network guard', () => {
  it('allows only listed host and port pairs', () => {
    const allow = [DYNAMODB_LOCAL_ENDPOINT];
    expect(isAllowed('127.0.0.1', 8000, allow)).toBe(true);
    expect(isAllowed('127.0.0.1', 8001, allow)).toBe(false);
    expect(isAllowed('localhost', 8000, allow)).toBe(false);
    expect(isAllowed('example.com', 443, allow)).toBe(false);
    expect(isAllowed(undefined, 8000, allow)).toBe(false);
    expect(endpointOf('http://127.0.0.1:8000')).toEqual({ host: '127.0.0.1', port: 8000 });
    expect(endpointOf('https://us.api.openai.com/v1')).toEqual({ host: 'us.api.openai.com', port: 443 });
  });

  it('lets the allowed endpoint through, over net and over fetch', async () => {
    const port = await localServer();
    uninstall = installNetworkGuard([{ host: '127.0.0.1', port }]);
    expect(await connectError({ host: '127.0.0.1', port })).toBeNull();
    const res = await fetch(`http://127.0.0.1:${port}/`);
    expect(await res.text()).toBe('hello');
  });

  it('rejects any other host, whatever form the connect call takes', async () => {
    const allowedPort = await localServer();
    const otherPort = await localServer();
    uninstall = installNetworkGuard([{ host: '127.0.0.1', port: allowedPort }]);
    for (const target of [{ host: 'example.com', port: 443 }, { host: '203.0.113.9', port: 80 }, { host: '127.0.0.1', port: otherPort }, { host: 'localhost', port: allowedPort }]) {
      const error = await connectError(target);
      expect(error, JSON.stringify(target)).toBeInstanceOf(NetworkGuardError);
    }
    const positional = await new Promise<Error | null>((resolve) => {
      const s = net.connect(80, 'example.org');
      s.once('error', resolve);
    });
    expect(positional).toBeInstanceOf(NetworkGuardError);
    const viaPath = await connectError({ path: '/var/run/docker.sock' });
    expect(viaPath).toBeInstanceOf(NetworkGuardError);
  });

  it('rejects fetch and http requests to other hosts before sending anything', async () => {
    const allowedPort = await localServer();
    uninstall = installNetworkGuard([{ host: '127.0.0.1', port: allowedPort }]);
    await expect(fetch('http://example.com/')).rejects.toThrow();
    const failed = await fetch('https://example.com/').then(() => null, (e: unknown) => e);
    expect(String((failed as { cause?: unknown }).cause)).toContain('not on the local allowlist');
    const viaHttp = await new Promise<Error>((resolve) => {
      http.get('http://203.0.113.9/', () => undefined).once('error', resolve);
    });
    expect(viaHttp).toBeInstanceOf(NetworkGuardError);
    expect((viaHttp as NetworkGuardError).destination).toBe('203.0.113.9:80');
  });

  it('removing the guard restores normal connections', async () => {
    const port = await localServer();
    const off = installNetworkGuard([]);
    expect(await connectError({ host: '127.0.0.1', port })).toBeInstanceOf(NetworkGuardError);
    off();
    expect(await connectError({ host: '127.0.0.1', port })).toBeNull();
  });
});
