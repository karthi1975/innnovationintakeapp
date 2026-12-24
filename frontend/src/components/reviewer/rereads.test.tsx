import { describe, expect, it, vi } from 'vitest';
import { AxiosError } from 'axios';
import { judgeReads, type Read } from './rereads.tsx';

const failure = (status?: number) =>
  status === undefined
    ? new AxiosError('Network Error', 'ERR_NETWORK')
    : new AxiosError('x', String(status), undefined, {}, { data: { error: { code: 'X', message: 'm' } }, status, statusText: '', headers: {}, config: {} as never });
const read = (what: string, q: Partial<Read['query']>): Read => ({ what, query: { isError: false, error: undefined, data: undefined, isPending: false, refetch: vi.fn(), ...q } });
const loaded = { data: { ok: 1 } };

describe('judgeReads', () => {
  it('is loading while a read has nothing yet', () => {
    expect(judgeReads([read('a', loaded), read('b', { isPending: true })]).state).toBe('loading');
  });
  it('is the full error when a read failed and there is nothing to show (first load)', () => {
    const r = judgeReads([read('a', loaded), read('b', { isError: true, error: failure() })]);
    expect(r.state).toBe('failed');
    expect(r.state === 'failed' && r.read.what).toBe('b');
  });
  it('keeps the page, listing the failed reads, when a read that has data failed again', () => {
    const bad = read('b', { isError: true, error: failure(), ...loaded });
    const r = judgeReads([read('a', loaded), bad]);
    expect(r).toEqual({ state: 'ready', failed: [bad] });
  });
  it.each([403, 404] as const)('removes the page on %s, even with data from before', (status) => {
    const r = judgeReads([read('a', { isError: true, error: failure(status), ...loaded })]);
    expect(r.state).toBe('gone');
    expect(r.state === 'gone' && r.status).toBe(status);
  });
  it('is ready with nothing failed when all is read', () => {
    expect(judgeReads([read('a', loaded)])).toEqual({ state: 'ready', failed: [] });
  });
});
