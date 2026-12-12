/**
 * An in-test fake of the file attachments API (`shared/src/api/attachments.ts`), layered over whichever fake is already
 * installed: attachment routes are answered here, every other route goes on to the fake underneath. It also answers the
 * storage link (`blobApi`), reports upload progress, and refuses what the server refuses, with the server's words: a wrong
 * type, a kind's accepted types, the size and count limits, a stage that does not allow adding, uploads switched off,
 * and a removal without the reason a BA or Admin must give. Test support only: nothing in the app imports it.
 */
import type { ApiErrorBody, ErrorCode } from '@intake/shared/api/common';
import { ERROR_STATUS } from '@intake/shared/api/common';
import {
  allowedTypesInWords,
  ATTACHMENT_TYPES,
  checkFileType,
  DEFAULT_ATTACHMENT_LIMITS,
  extensionOf,
  formatBytes,
  NOT_SCANNED_LABEL,
  type AttachmentDto,
  type AttachmentLimits,
  type AttachmentStatus,
  type ListAttachmentsResponse,
} from '@intake/shared/api/attachments';
import type { DoorsOverview } from '@intake/shared/api/doors';
import type { MeResponse } from '@intake/shared/api/me';
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';
import { blobApi } from '../services/attachmentService.ts';

export interface AttachmentCall {
  method: string;
  path: string;
  body?: unknown;
}

export const STATUS_TEXT: Record<AttachmentStatus, string> = {
  uploading: 'Uploading',
  scanning: 'Checking for viruses (sample check, local only)',
  clean: 'No virus found by the sample check (local only, not a real scanner)',
  infected: 'Blocked by the sample virus check. The file was deleted.',
  notScanned: NOT_SCANNED_LABEL,
  removed: 'This file was removed',
};

/** A document kind as the fake server knows it (the browser may or may not have been told). */
export interface FakeKind {
  label: string;
  accepted: string[];
}

export const SAM = { oid: 'u-sam', name: 'Sam Rivera' };
export const BEA = { oid: 'u-bea', name: 'Bea Lin' };

export class FakeAttachmentsApi {
  files: AttachmentDto[] = [];
  /** `false`: uploads are off in this stage (D-43). */
  available = true;
  scanning: 'none' | 'external' = 'none';
  limits: AttachmentLimits = { ...DEFAULT_ATTACHMENT_LIMITS };
  /** Who is asking. A staff person must give a reason to remove a file, and may remove any. */
  /** The server's say on whether this person may add a file now. */
  canAdd = true;
  actor: { oid: string; name: string; staff: boolean } = { ...SAM, staff: false };
  kinds: Record<string, FakeKind> = {};
  calls: AttachmentCall[] = [];
  /** What the storage link received. */
  puts: { url: string; headers: Record<string, string>; size: number }[] = [];
  /** The next start is refused with this (who or when: 403 and 409 in the real thing). */
  refuseStart: { code: ErrorCode; message: string } | null = null;
  /** The next send of bytes fails (the connection dropped). */
  failNextPut = false;
  /** While set, the send stops half-way and waits for this to resolve (so a test can read the progress). */
  holdPut: Promise<void> | null = null;
  /** Runs after any change to the files, so a test can move the IT domain fake along. */
  onChange: (() => void) | undefined;
  /** Also answer GET /me, for a test with no other fake underneath. */
  serveMe = false;
  /** What /me says the person's roles are, when a test wants it to differ from what the server then does. */
  meRoles: string[] | undefined;
  /** The request has moved on since the person added their files: they may no longer remove them. */
  ownLocked = false;
  /** The next reads of the list fail (the server could not be reached). */
  failList = 0;
  /**
   * The IT domain fake's overview, with what each required-document requirement asks for. Any change to the files then
   * moves those requirements the way the server does: complete while enough ready files carry the kind, and a record
   * of "kept outside the app" completes it too.
   */
  doors: { holder: { overview: DoorsOverview }; asks: Record<string, { kindId: string; minFiles: number }> } | undefined;
  private previousApi: typeof api.defaults.adapter;
  private previousBlob: typeof blobApi.defaults.adapter;
  private nextId = 1;

  install(): void {
    this.previousApi = api.defaults.adapter;
    this.previousBlob = blobApi.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
    blobApi.defaults.adapter = (config) => this.handleBlob(config);
  }
  uninstall(): void {
    if (this.previousApi !== undefined) api.defaults.adapter = this.previousApi;
    if (this.previousBlob !== undefined) blobApi.defaults.adapter = this.previousBlob;
  }
  writes(): AttachmentCall[] {
    return this.calls.filter((c) => c.method !== 'GET');
  }

  /** A file already on the request. */
  addFile(partial: Partial<AttachmentDto> & Pick<AttachmentDto, 'displayName'>): AttachmentDto {
    const status = partial.status ?? 'notScanned';
    const file: AttachmentDto = {
      id: `f${this.nextId++}`,
      contentType: 'application/pdf',
      size: 240 * 1024,
      status,
      statusLabel: STATUS_TEXT[status],
      documentKindId: null,
      uploadedBy: { ...SAM },
      uploadedAt: '2026-01-02T10:00:00.000Z',
      mine: false,
      downloadable: false,
      canRemove: false,
      canRetag: false,
      reasonRequired: false,
      ...partial,
    };
    this.files.push(file);
    return file;
  }

  /** The scan finished (the cloud scanner reports back). */
  finishScan(id: string, result: 'clean' | 'infected'): void {
    const f = this.files.find((x) => x.id === id);
    if (f) this.set(f, result);
    this.changed();
  }

  /** Put a file in a status without the scan steps (a test that wants a file to be "still checking" again). */
  setStatus(id: string, status: AttachmentStatus): void {
    const f = this.files.find((x) => x.id === id);
    if (f) this.set(f, status);
  }

  private changed(): void {
    this.syncDoors();
    this.onChange?.();
  }

  /**
   * A required document is complete while enough files of its kind are ready (or its place has been recorded). The
   * overview is replaced by a copy, so a query that holds the old one sees a new value, as it would from a real server.
   */
  private syncDoors(): void {
    if (!this.doors) return;
    const { holder, asks } = this.doors;
    holder.overview = {
      ...holder.overview,
      requirements: holder.overview.requirements.map((r) => {
        const ask = asks[r.requirementId];
        if (!ask || r.state === 'waived') return { ...r };
        const ready = this.files.filter((f) => f.documentKindId === ask.kindId && (f.status === 'clean' || (f.status === 'notScanned' && this.scanning === 'none'))).length;
        const done = ready >= ask.minFiles || r.recordedElsewhere !== undefined;
        return { ...r, complete: done, satisfied: done, state: done ? 'complete' : 'notStarted' };
      }),
    };
  }

  private recordKept(config: InternalAxiosRequestConfig, rid: string, req: { location?: string; reason?: string; expectedVersion?: number }) {
    this.calls.push({ method: 'POST', path: `/doors/requirements/${rid}/recorded-elsewhere`, body: req });
    const r = this.doors?.holder.overview.requirements.find((x) => x.requirementId === rid);
    if (!r) return this.fail(config, 'NOT_FOUND', 'That requirement does not exist.');
    if (req.expectedVersion !== r.version) this.fail(config, 'CONFLICT', 'Someone else changed this requirement.');
    if (!req.location?.trim() || !req.reason?.trim()) this.fail(config, 'VALIDATION', 'Say where it is kept and why.');
    r.recordedElsewhere = { location: req.location, reason: req.reason, by: BEA.name, at: '2026-01-02T10:00:00.000Z' };
    r.version += 1;
    this.syncDoors();
    return this.ok(config, { requirement: this.doors?.holder.overview.requirements.find((x) => x.requirementId === rid) ?? r });
  }

  private set(f: AttachmentDto, status: AttachmentStatus): void {
    f.status = status;
    f.statusLabel = STATUS_TEXT[status];
  }

  private view(f: AttachmentDto): AttachmentDto {
    const mine = f.uploadedBy.oid === this.actor.oid;
    // A removed file is a notice: the owner reads the date only, staff also the role and the reason. Nothing can be done with it.
    if (f.status === 'removed') {
      const removal = f.removal ?? { at: '2026-01-02T10:00:00.000Z' };
      return {
        ...f,
        mine,
        downloadable: false,
        canRemove: false,
        canRetag: false,
        reasonRequired: false,
        ...(this.actor.staff ? {} : { displayName: 'A file was removed', statusLabel: 'A file was removed', removal: { at: removal.at } }),
      };
    }
    return {
      ...f,
      mine,
      downloadable: f.status === 'clean' || (f.status === 'notScanned' && this.scanning === 'none'),
      canRemove: f.status !== 'uploading' && (this.actor.staff || (mine && !this.ownLocked)),
      reasonRequired: this.actor.staff,
      canRetag: f.canRetag && f.status !== 'uploading',
    };
  }

  private fail(config: InternalAxiosRequestConfig, code: ErrorCode, message: string, extra: Partial<ApiErrorBody['error']> = {}): never {
    const status = ERROR_STATUS[code];
    throw new AxiosError(message, String(status), config, {}, { data: { error: { code, message, ...extra } } satisfies ApiErrorBody, status, statusText: '', headers: {}, config });
  }
  private ok<T>(config: InternalAxiosRequestConfig, data: T, status = 200) {
    return { data, status, statusText: 'OK', headers: {}, config, request: {} };
  }

  private async handleBlob(config: InternalAxiosRequestConfig) {
    const size = config.data instanceof Blob ? config.data.size : 0;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(config.headers.toJSON() as Record<string, unknown>)) if (typeof v === 'string') headers[k.toLowerCase()] = v;
    if (this.failNextPut) {
      this.failNextPut = false;
      throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
    }
    const total = size;
    config.onUploadProgress?.({ loaded: Math.floor(total * 0.4), total, bytes: 0, lengthComputable: true });
    if (this.holdPut) {
      const held = this.holdPut;
      const cancelled = new Promise<never>((_, reject) => config.signal?.addEventListener?.('abort', () => reject(new axios.CanceledError('canceled', config))));
      await Promise.race([held, cancelled]);
    }
    config.onUploadProgress?.({ loaded: total, total, bytes: 0, lengthComputable: true });
    this.puts.push({ url: config.url ?? '', headers, size });
    return this.ok(config, '');
  }

  private async handle(config: InternalAxiosRequestConfig) {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    if (this.serveMe && method === 'GET' && path === '/me') {
      const me: MeResponse = {
        oid: this.actor.oid,
        email: 'person@example.org',
        name: this.actor.name,
        roles: this.meRoles ?? (this.actor.staff ? ['ba'] : ['submitter']),
        domains: [],
        capabilities: { scoringAvailable: false, attachmentsAvailable: this.available, phiWarning: true },
      };
      return this.ok(config, me);
    }
    const kept = /^\/submissions\/[^/]+\/doors\/requirements\/([^/]+)\/recorded-elsewhere$/.exec(path);
    if (kept && method === 'POST' && this.doors) return this.recordKept(config, decodeURIComponent(kept[1] ?? ''), body as { location?: string; reason?: string; expectedVersion?: number });
    const m = /^\/submissions\/([^/]+)\/attachments(?:\/([^/]+))?(?:\/(complete|download|kind))?$/.exec(path);
    if (!m) return typeof this.previousApi === 'function' ? this.previousApi(config) : this.fail(config, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    this.calls.push({ method, path, body });
    const aid = m[2] === undefined ? undefined : decodeURIComponent(m[2]);
    const action = m[3];

    if (method === 'GET' && aid === undefined) {
      if (this.failList > 0) {
        this.failList -= 1;
        this.fail(config, 'INTERNAL', 'The files could not be read.');
      }
      const res: ListAttachmentsResponse = {
        items: this.files.map((f) => this.view(f)),
        limits: { ...this.limits, allowedExtensions: ATTACHMENT_TYPES.map((t) => t.ext), allowedInWords: allowedTypesInWords() },
        kinds: Object.entries(this.kinds).map(([id, k]) => ({ id, label: k.label, acceptedExtensions: [...k.accepted] })),
        canAdd: this.available && this.canAdd,
        available: this.available,
        scanned: this.scanning !== 'none',
      };
      return this.ok(config, res);
    }

    if (method === 'POST' && aid === undefined) return this.start(config, body as { filename: string; contentType: string; size: number; documentKindId?: string | null });

    const file = this.files.find((f) => f.id === aid);
    if (!file) return this.fail(config, 'NOT_FOUND', 'That file was not found.');

    if (method === 'POST' && action === 'complete') {
      this.set(file, this.scanning === 'none' ? 'notScanned' : 'scanning');
      this.changed();
      return this.ok(config, { attachment: this.view(file) });
    }
    if (method === 'GET' && action === 'download') {
      const v = this.view(file);
      if (!v.downloadable) {
        const message =
          file.status === 'infected'
            ? 'This file was blocked by the virus scan.'
            : file.status === 'scanning'
              ? 'This file is still being checked for viruses. Try again in a moment.'
              : 'This file is not ready yet. It is still being uploaded.';
        this.fail(config, 'REQUIREMENT_UNMET', message, { blockedBy: [message] });
      }
      return this.ok(config, { url: `/api/local-blobs/${file.id}?sig=x`, fileName: file.displayName, expiresAt: '2026-01-02T10:05:00.000Z' });
    }
    if (method === 'PUT' && action === 'kind') {
      const req = body as { documentKindId: string | null };
      const kind = req.documentKindId ? this.kinds[req.documentKindId] : undefined;
      if (req.documentKindId && !kind) this.fail(config, 'VALIDATION', 'That kind of document is not one this request type uses.');
      if (kind && !kind.accepted.includes(extensionOf(file.displayName) ?? ''))
        this.fail(config, 'UNSUPPORTED_MEDIA_TYPE', `${kind.label} must be ${allowedTypesInWords(kind.accepted)}. This file is a .${extensionOf(file.displayName)} file.`);
      file.documentKindId = req.documentKindId;
      this.changed();
      return this.ok(config, { attachment: this.view(file) });
    }
    if (method === 'DELETE' && action === undefined) {
      const req = (body ?? {}) as { reason?: string };
      const reason = req.reason?.trim() ?? '';
      if (this.actor.staff && reason === '') this.fail(config, 'REASON_REQUIRED', 'Say why you are removing this file.');
      if (!this.actor.staff && file.uploadedBy.oid !== this.actor.oid)
        this.fail(config, 'FORBIDDEN', 'You can remove only the files you added.');
      file.status = 'removed';
      file.statusLabel = STATUS_TEXT.removed;
      file.removal = { at: '2026-01-05T09:00:00.000Z', by: 'Business analyst', ...(reason !== '' ? { reason } : {}) };
      this.changed();
      return this.ok(config, { removed: true, id: file.id });
    }
    return this.fail(config, 'NOT_FOUND', `fake: no attachment route ${method} ${path}`);
  }

  private start(config: InternalAxiosRequestConfig, req: { filename: string; contentType: string; size: number; documentKindId?: string | null }) {
    if (this.refuseStart) {
      const r = this.refuseStart;
      this.refuseStart = null;
      this.fail(config, r.code, r.message);
    }
    if (!this.available)
      this.fail(config, 'SERVICE_UNAVAILABLE', 'Attaching files is switched off here because files cannot be checked for viruses yet. Keep the file where it is and say where, if the requirement allows it.');
    const type = checkFileType(req.filename, req.contentType);
    if (!type.ok) this.fail(config, 'UNSUPPORTED_MEDIA_TYPE', type.message);
    const kind = req.documentKindId ? this.kinds[req.documentKindId] : undefined;
    if (kind && !kind.accepted.includes(extensionOf(req.filename) ?? ''))
      this.fail(config, 'UNSUPPORTED_MEDIA_TYPE', `${kind.label} must be ${allowedTypesInWords(kind.accepted)}. This file is a .${extensionOf(req.filename)} file.`);
    if (req.size < 1) this.fail(config, 'VALIDATION', 'This file is empty.');
    if (req.size > this.limits.maxFileBytes) this.fail(config, 'PAYLOAD_TOO_LARGE', `This file is ${formatBytes(req.size)}. Files can be at most ${formatBytes(this.limits.maxFileBytes)}.`);
    const id = `f${this.nextId++}`;
    const file: AttachmentDto = {
      id,
      displayName: req.filename,
      contentType: req.contentType,
      size: req.size,
      status: 'uploading',
      statusLabel: STATUS_TEXT.uploading,
      documentKindId: req.documentKindId ?? null,
      uploadedBy: { oid: this.actor.oid, name: this.actor.name },
      uploadedAt: '2026-01-02T10:00:00.000Z',
      mine: true,
      downloadable: false,
      canRemove: false,
      canRetag: true,
      reasonRequired: false,
    };
    this.files.push(file);
    return this.ok(
      config,
      {
        attachment: this.view(file),
        upload: { method: 'PUT', url: `/api/local-blobs/${id}?sig=x`, fields: {}, headers: { 'content-type': req.contentType }, expiresAt: '2026-01-02T10:15:00.000Z' },
      },
      201,
    );
  }
}
