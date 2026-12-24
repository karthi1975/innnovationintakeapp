/**
 * An in-test fake of the similar-requests routes (ARCH-ai-assistance 2.3). It sits in front of whatever adapter is
 * installed and answers only its own four routes. It keeps the server's rules that matter to the screens: a requester
 * gets 403, "Not similar" moves an item to `dismissed` and the undo moves it back, and no list carries a score.
 * It never calls a model. Test support only.
 */
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import { ERROR_STATUS } from '@intake/shared/api/common';
import type { NotSimilarRequest, SimilarItem, SimilarResponse } from '@intake/shared/api/retrieval';
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';

export interface SimilarCall {
  method: string;
  path: string;
  body?: unknown;
}

export const similarItem = (n: number, extra: Partial<SimilarItem> = {}): SimilarItem => ({
  id: `p${n}`,
  reference: `INN-2025-000${n}`,
  title: `Past request ${n}`,
  stageLabel: 'Decided',
  outcome: 'Approved',
  matchedBy: 'words',
  explanation: { kind: 'phrases', phrases: ['badge printers', 'check-in'] },
  ...extra,
});

export const similarList = (items: SimilarItem[] = [similarItem(1), similarItem(2)], extra: Partial<SimilarResponse> = {}): SimilarResponse => ({
  state: 'ok',
  rankedBy: 'words',
  items,
  dismissed: [],
  ...extra,
});

export class FakeSimilarApi {
  calls: SimilarCall[] = [];
  /** The list for the coordinator (key ''), or for a domain (key the domain id). */
  lists: Record<string, SimilarResponse> = { '': similarList() };
  /** Answer every read with this status and code (for example 403 FORBIDDEN, or 500 INTERNAL). */
  refuse?: { code: ErrorCode };
  /** Fail the next read once. */
  failNextRead = false;
  /** Every read fails (the page reads once for the mark on "Details", and again when the box is opened). */
  failReads = false;
  /** Fail the next write once. */
  failNextWrite = false;
  private previous: typeof api.defaults.adapter;

  install(): void {
    this.previous = api.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
  }
  uninstall(): void {
    if (this.previous !== undefined) api.defaults.adapter = this.previous;
  }
  reads(): SimilarCall[] {
    return this.calls.filter((c) => c.method === 'GET');
  }
  writes(): SimilarCall[] {
    return this.calls.filter((c) => c.method !== 'GET');
  }

  private fail(config: InternalAxiosRequestConfig, code: ErrorCode, message: string): never {
    const status = ERROR_STATUS[code];
    throw new AxiosError(message, String(status), config, {}, { data: { error: { code, message } } satisfies ApiErrorBody, status, statusText: '', headers: {}, config });
  }
  private ok<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
    return { data: structuredClone(data), status: 200, statusText: 'OK', headers: {}, config, request: {} };
  }

  private async handle(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    const read = /^\/submissions\/[^/]+\/similar(?:\/domains\/([^/]+))?$/.exec(path);
    const write = /^\/submissions\/[^/]+\/similar\/([^/]+)\/not-similar(\/undo)?$/.exec(path);
    if (!read && !write) {
      if (typeof this.previous === 'function') return this.previous(config) as Promise<AxiosResponse>;
      this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    }
    this.calls.push({ method, path, body });

    if (read && method === 'GET') {
      if (this.refuse) this.fail(config, this.refuse.code, 'Refused.');
      if (this.failReads) throw new Error('The similar requests could not be read.');
      if (this.failNextRead) {
        this.failNextRead = false;
        throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
      }
      const key = read[1] ? decodeURIComponent(read[1]) : '';
      return this.ok(config, this.lists[key] ?? similarList([]));
    }
    if (write && method === 'POST') {
      if (this.refuse) this.fail(config, this.refuse.code, 'Refused.');
      if (this.failNextWrite) {
        this.failNextWrite = false;
        this.fail(config, 'INTERNAL', 'The server could not do that.');
      }
      const key = (body as NotSimilarRequest | undefined)?.domain ?? '';
      const list = this.lists[key];
      const otherId = decodeURIComponent(write[1] ?? '');
      if (!list) this.fail(config, 'NOT_FOUND', 'No list.');
      if (write[2]) {
        const back = list.dismissed.find((d) => d.id === otherId);
        list.dismissed = list.dismissed.filter((d) => d.id !== otherId);
        if (back) list.items.push({ ...similarItem(0), ...back });
        return this.ok(config, { otherId, hidden: false });
      }
      const gone = list.items.find((i) => i.id === otherId);
      list.items = list.items.filter((i) => i.id !== otherId);
      if (gone) list.dismissed.push({ id: gone.id, reference: gone.reference, title: gone.title, stageLabel: gone.stageLabel, ...(gone.outcome ? { outcome: gone.outcome } : {}) });
      return this.ok(config, { otherId, hidden: true });
    }
    this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
  }
}
