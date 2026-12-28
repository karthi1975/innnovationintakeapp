/** Test support: make the reads of a loaded page fail (a dropped connection, or a refusal) and trigger the re-read. */
import type { QueryClient } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { AxiosError } from 'axios';
import { api } from '../services/api.ts';

/** GET requests whose path matches fail: a network error, or the status given (with the API's error body). Returns the undo. */
export function failGets(path: RegExp, status?: 401 | 403 | 404 | 503): () => void {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
    if ((c.method ?? 'get').toLowerCase() === 'get' && path.test(c.url ?? '')) {
      if (status === undefined) throw new AxiosError('Network Error', 'ERR_NETWORK', c as never, {});
      throw new AxiosError(
        'x',
        String(status),
        c as never,
        {},
        {
          data: { error: { code: status === 403 ? 'FORBIDDEN' : status === 404 ? 'NOT_FOUND' : 'UNAVAILABLE', message: 'no' } },
          status,
          statusText: '',
          headers: {},
          config: c as never,
        },
      );
    }
    return inner(c as never);
  }) as never;
  return () => {
    api.defaults.adapter = inner as never;
  };
}

/** Every query on screen reads again now (a window refocus, a door save, a step), and the page is given time to show the outcome. */
export async function reread(client: QueryClient): Promise<void> {
  await act(async () => {
    await client.refetchQueries({ type: 'active' });
  });
}

/** GET requests whose path matches answer after `ms` (a slow read: an instant fake hides what a read in progress does to a page). Returns the undo. */
export function slowGets(path: RegExp, ms: number): () => void {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  api.defaults.adapter = (async (c: { method?: string; url?: string }) => {
    if ((c.method ?? 'get').toLowerCase() === 'get' && path.test(c.url ?? '')) await new Promise((done) => setTimeout(done, ms));
    return inner(c as never);
  }) as never;
  return () => {
    api.defaults.adapter = inner as never;
  };
}
