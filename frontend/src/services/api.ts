/**
 * The one Axios client. Components never call this directly: page -> query hook -> service ->
 * this client. Identity comes from the active platform (`@platform`): the mock adds
 * X-Local-Persona; Azure will add a bearer token (T32).
 */
import { onlineManager } from '@tanstack/react-query';
import axios, { type AxiosRequestConfig } from 'axios';
import { getRequestHeaders, handleUnauthorized } from '@platform';
import { API_CONFIG } from '../config/api.ts';
import { currentWriteGate, WriteBlocked, WriteOffline, type WriteGate } from './writeGate.ts';

export const api = axios.create({ baseURL: API_CONFIG.baseUrl, timeout: API_CONFIG.timeoutMs });

const isWrite = (method: string | undefined): boolean => (method ?? 'get').toLowerCase() !== 'get';

api.interceptors.request.use(async (config) => {
  // While the page is in doubt about an earlier write (see `writeGate`), no write leaves it: reads still do.
  const gate = currentWriteGate();
  // Offline, a write is refused at once (a save that tries again by itself is let through: it fails as it does today and waits).
  if (isWrite(config.method) && config.keepsTrying !== true && !onlineManager.isOnline()) throw new WriteOffline();
  if (isWrite(config.method) && config.harmless !== true && gate?.inDoubt()) throw new WriteBlocked();
  // The gate is bound now, when the write is sent: its lost answer may arrive after the person has moved on to another page.
  if (gate) config.sentFrom = gate;
  const headers = await getRequestHeaders();
  for (const [name, value] of Object.entries(headers)) config.headers.set(name, value);
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) handleUnauthorized();
    // A write whose answer never came (or was a fault) may have been taken: the page is in doubt until it has read again.
    // A save that tries again by itself (`keepsTrying`) starts no doubt but is held while one stands; a `harmless` write starts none and is never held.
    if (axios.isAxiosError(error) && isWrite(error.config?.method) && error.config?.keepsTrying !== true && error.config?.harmless !== true) {
      const status = error.response?.status;
      if (status === undefined ? error.code !== 'ERR_CANCELED' : status >= 500) error.config?.sentFrom?.lost();
    }
    return Promise.reject(error);
  },
);

export async function get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  return (await api.get<T>(url, config)).data;
}
export async function post<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  return (await api.post<T>(url, body, config)).data;
}
export async function put<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  return (await api.put<T>(url, body, config)).data;
}
export async function patch<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  return (await api.patch<T>(url, body, config)).data;
}
export async function del<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  return (await api.delete<T>(url, config)).data;
}

declare module 'axios' {
  interface AxiosRequestConfig {
    /** A save that the page sends again by itself until it is answered (the autosave of answers). */
    keepsTrying?: boolean;
    /** A write that is only a record, or harmless to repeat (an audit record, a hide, a draft request): it never starts a doubt and is never held back by one. */
    harmless?: boolean;
    /** The page's gate at the moment the write was sent (set by the client). */
    sentFrom?: WriteGate;
  }
}
