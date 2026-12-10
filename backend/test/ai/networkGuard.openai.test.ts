import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { OPENAI_BASE_URL } from '../../src/adapters/openai/OpenAiHipaaClient.ts';
import { DYNAMODB_LOCAL_ENDPOINT, endpointOf, installNetworkGuard, isAllowed, NetworkGuardError, OPENAI_LOCAL_ENDPOINT } from '../../src/local/networkGuard.ts';

let uninstall: (() => void) | undefined;
afterEach(() => uninstall?.());

describe('local network allowlist with the AI endpoint', () => {
  it('the allowed AI destination is exactly the host and port of the pinned base URL', () => {
    expect(OPENAI_LOCAL_ENDPOINT).toEqual(endpointOf(OPENAI_BASE_URL));
  });

  it('allows the AI endpoint and the local database, and nothing near them', () => {
    const allow = [DYNAMODB_LOCAL_ENDPOINT, OPENAI_LOCAL_ENDPOINT];
    expect(isAllowed('us.api.openai.com', 443, allow)).toBe(true);
    for (const [host, port] of [
      ['api.openai.com', 443],
      ['eu.api.openai.com', 443],
      ['us.api.openai.com', 80],
      ['us.api.openai.com', 8443],
      ['us.api.openai.com.evil.com', 443],
      ['example.com', 443],
    ] as const) {
      expect(isAllowed(host, port, allow), `${host}:${port}`).toBe(false);
    }
  });

  it('refuses a socket to another AI host before any packet is sent', async () => {
    uninstall = installNetworkGuard([DYNAMODB_LOCAL_ENDPOINT, OPENAI_LOCAL_ENDPOINT]);
    const error = await new Promise<unknown>((resolve) => {
      const socket = net.connect({ host: 'api.openai.com', port: 443 });
      socket.once('error', resolve);
      socket.once('connect', () => resolve(undefined));
    });
    expect(error).toBeInstanceOf(NetworkGuardError);
  });
});
