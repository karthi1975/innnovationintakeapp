/**
 * The one Axios client. Components never call this directly: page -> query hook -> service ->
 * this client. Identity comes from the active platform (`@platform`): the mock adds
 * X-Local-Persona; Azure will add a bearer token (T32).
 */
import axios, { type AxiosRequestConfig } from 'axios';
import { getRequestHeaders, handleUnauthorized } from '@platform';
import { API_CONFIG } from '../config/api.ts';

export const api = axios.create({ baseURL: API_CONFIG.baseUrl, timeout: API_CONFIG.timeoutMs });

api.interceptors.request.use(async (config) => {
  const headers = await getRequestHeaders();
  for (const [name, value] of Object.entries(headers)) config.headers.set(name, value);
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) handleUnauthorized();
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
