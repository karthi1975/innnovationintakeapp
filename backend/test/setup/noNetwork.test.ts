import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { NetworkGuardError } from '../../src/local/networkGuard.ts';

const causeOf = (e: unknown): unknown => (e instanceof Error && e.cause !== undefined ? causeOf(e.cause) : e);

describe('the unit suite cannot reach the network (global guard)', () => {
  it('a request to any host but this machine fails with the guard\'s error, before a packet is sent', async () => {
    for (const url of ['https://us.api.openai.com/v1/chat/completions', 'https://example.com/', 'http://10.255.255.1/', 'http://127.0.0.2:8999/']) {
      const error = await fetch(url).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error, url).not.toBeNull();
      expect(causeOf(error), url).toBeInstanceOf(NetworkGuardError);
    }
  });

  it('127.0.0.1 on any port still works (DynamoDB Local, in-process servers)', async () => {
    const server = http.createServer((_, res) => res.end('hello'));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
      expect(await res.text()).toBe('hello');
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});
