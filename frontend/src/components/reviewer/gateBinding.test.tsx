// The gate is bound when a write is SENT: a lost answer that arrives after the page changed tells the page that sent it, not the one now showing.
// And a Reload waits only for the reads it names: a side panel that hangs does not hold it.
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../services/api.ts';
import { installWriteGate, type WriteGate } from '../../services/writeGate.ts';
import { readFresh } from './answerLost.ts';

let before: typeof api.defaults.adapter;
afterEach(() => {
  if (before) api.defaults.adapter = before as never;
});

describe('the gate that was current when the write was sent hears of its lost answer', () => {
  it('request 1 is lost after the page moved on to another gate: the first page is told, the second is not', async () => {
    before = api.defaults.adapter;
    const first: WriteGate = { inDoubt: () => false, lost: vi.fn() };
    const second: WriteGate = { inDoubt: () => false, lost: vi.fn() };
    let fail: () => void = () => undefined;
    const sent = vi.fn();
    api.defaults.adapter = ((c: never) =>
      new Promise((_resolve, reject) => {
        sent();
        fail = () => reject(new AxiosError('Network Error', 'ERR_NETWORK', c));
      })) as never;
    const offFirst = installWriteGate(first);
    const one = api.post('/one').catch(() => undefined);
    await waitFor(() => expect(sent).toHaveBeenCalled());
    offFirst();
    const offSecond = installWriteGate(second); // the person went to another page while request 1 was on its way
    fail();
    await one;
    expect(first.lost).toHaveBeenCalledTimes(1);
    expect(second.lost).not.toHaveBeenCalled();
    offSecond();
  });
});

describe('Reload waits only for the reads it names', () => {
  it('a side panel that never answers does not hold it', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function Page() {
      useQuery({ queryKey: ['named'], queryFn: async () => 1 });
      useQuery({ queryKey: ['side'], queryFn: () => new Promise<number>(() => undefined) });
      return null;
    }
    render(
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(client.getQueryState(['named'])?.status).toBe('success'));
    const done = await Promise.race([readFresh(client, [['named']]).then(() => 'read'), new Promise((r) => setTimeout(() => r('held'), 1500))]);
    expect(done).toBe('read');
  });
});
