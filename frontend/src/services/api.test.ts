import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePersonaStore } from '../platform/mock/personaStore.ts';
import { api, del, get, patch, post, put } from './api.ts';

let seen: InternalAxiosRequestConfig[] = [];
let status = 200;

const adapter: AxiosAdapter = async (config) => {
  seen.push(config);
  const response = { data: { ok: true }, status, statusText: '', headers: {}, config };
  if (status >= 400) throw new AxiosError('failed', String(status), config, null, response);
  return response;
};

beforeEach(() => {
  seen = [];
  status = 200;
  api.defaults.adapter = adapter;
  usePersonaStore.setState({ personaId: null });
});

describe('api client', () => {
  it('uses the /api base URL and attaches the platform headers', async () => {
    usePersonaStore.getState().select('ana-shah');
    expect(await get('/me')).toEqual({ ok: true });
    expect(seen[0]?.baseURL).toBe('/api');
    expect(seen[0]?.headers.get('X-Local-Persona')).toBe('ana-shah');
  });

  it('exposes get, post, put, patch and del', async () => {
    await post('/x', { a: 1 });
    await put('/x', { a: 2 });
    await patch('/x', { a: 3 });
    await del('/x');
    expect(seen.map((c) => c.method)).toEqual(['post', 'put', 'patch', 'delete']);
    expect(JSON.parse(String(seen[0]?.data))).toEqual({ a: 1 });
  });

  it('on a 401 calls the platform handler (mock: back to the picker) and still rejects', async () => {
    usePersonaStore.getState().select('ana-shah');
    status = 401;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(get('/me')).rejects.toBeInstanceOf(AxiosError);
    expect(usePersonaStore.getState().personaId).toBeNull();
    spy.mockRestore();
  });

  it('does not sign anyone out on other errors', async () => {
    usePersonaStore.getState().select('ana-shah');
    status = 500;
    await expect(get('/me')).rejects.toBeInstanceOf(AxiosError);
    expect(usePersonaStore.getState().personaId).toBe('ana-shah');
  });
});
