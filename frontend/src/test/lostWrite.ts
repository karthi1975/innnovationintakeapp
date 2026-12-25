/** Test support: the next write is lost. The server takes it (or not), and the browser gets no answer at all. Returns the undo. */
import { AxiosError } from 'axios';
import { api } from '../services/api.ts';

export function loseNextWrite(applyFirst: boolean): () => void {
  const inner = api.defaults.adapter as (c: never) => Promise<unknown>;
  let used = false;
  api.defaults.adapter = (async (c: { method?: string }) => {
    if (!used && (c.method ?? 'get').toLowerCase() !== 'get') {
      used = true;
      if (applyFirst) await inner(c as never);
      throw new AxiosError('Network Error', 'ERR_NETWORK', c as never, {});
    }
    return inner(c as never);
  }) as never;
  return () => {
    api.defaults.adapter = inner as never;
  };
}
