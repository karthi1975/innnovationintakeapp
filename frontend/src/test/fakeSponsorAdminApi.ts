/**
 * An in-test fake of the approved-sponsors admin API (ARCH-approved-sponsors 3.3), installed on the app's axios
 * client. It answers `/me` and the sponsor and intake-contact routes, and behaves as the design says: admin only
 * (403 otherwise), a trimmed 1 to 120 field rule (400 with `fieldErrors`), 409 `DUPLICATE_EMAIL` naming the other
 * sponsor, 409 `CONFLICT` for a stale version, history per sponsor, and the intake contact with its own version.
 * Test support only: nothing in the app imports it. Made-up names and `example.org` addresses only.
 */
import type { ApiErrorBody } from '@intake/shared/api/common';
import type { MeResponse } from '@intake/shared/api/me';
import type {
  AdminSponsorDto,
  AdminSponsorListDto,
  CreateSponsorRequest,
  PutIntakeContactRequest,
  SponsorEventKind,
  SponsorHistoryDto,
  UpdateSponsorRequest,
} from '@intake/shared/api/sponsors';
import type { Contact } from '@intake/shared/definitions/doors';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';

export interface SponsorCall {
  method: string;
  path: string;
  body?: unknown;
}

interface Event {
  kind: SponsorEventKind;
  fields: string[];
  byName: string;
  at: string;
}

const ACTOR = 'Ada Park';
const FIELDS = ['name', 'email', 'department', 'title'] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const sponsorRow = (id: string, name: string, extra: Partial<AdminSponsorDto> = {}): AdminSponsorDto => ({
  id,
  name,
  email: `${id}@example.org`,
  department: 'Example Department',
  title: 'Example Title',
  active: true,
  updatedAt: '2026-03-02T15:00:00.000Z',
  updatedByName: ACTOR,
  version: 1,
  ...extra,
});

export class FakeSponsorAdminApi {
  calls: SponsorCall[] = [];
  me: MeResponse = {
    oid: 'ada-oid',
    email: 'ada@example.org',
    name: ACTOR,
    roles: ['admin'],
    domains: [],
    capabilities: { scoringAvailable: true, attachmentsAvailable: true, phiWarning: true },
  };
  sponsors: AdminSponsorDto[] = [
    sponsorRow('sp1', 'Quinn Example', { title: 'Director', department: 'Imaging' }),
    sponsorRow('sp2', 'Robin Sample', { title: 'Manager', department: 'Pharmacy', active: false, version: 3 }),
    sponsorRow('sp3', 'Sam Demo', { sample: true, title: 'Chief', department: 'Surgery' }),
  ];
  contact: Contact | null = null;
  contactVersion = 0;
  /** The next list read fails (once). */
  failList = false;
  /** The next write fails with a server error (once). */
  failWrite = false;
  private events = new Map<string, Event[]>();
  private previous: typeof api.defaults.adapter;
  private clock = 0;

  constructor() {
    this.events.set('sp1', [{ kind: 'added', fields: [], byName: ACTOR, at: '2026-03-01T10:00:00.000Z' }]);
    this.events.set('sp2', [
      { kind: 'added', fields: [], byName: ACTOR, at: '2026-03-01T10:00:00.000Z' },
      { kind: 'changed', fields: ['title', 'department'], byName: 'Blake Admin', at: '2026-03-02T11:00:00.000Z' },
      { kind: 'deactivated', fields: [], byName: ACTOR, at: '2026-03-02T15:00:00.000Z' },
    ]);
  }

  install(): void {
    this.previous = api.defaults.adapter;
    api.defaults.adapter = (config) => this.handle(config);
  }
  uninstall(): void {
    if (this.previous !== undefined) api.defaults.adapter = this.previous;
  }
  writes(): SponsorCall[] {
    return this.calls.filter((c) => c.method !== 'GET');
  }
  /** Another administrator changes a sponsor behind this screen's back: the version moves on. */
  changedElsewhere(id: string, patch: Partial<AdminSponsorDto>): void {
    const s = this.sponsors.find((x) => x.id === id)!;
    Object.assign(s, patch, { version: s.version + 1, updatedByName: 'Blake Admin' });
  }
  asSubmitter(): void {
    this.me = { ...this.me, roles: ['submitter'] };
  }

  private fail(config: InternalAxiosRequestConfig, status: number, code: string, message: string, extra: Record<string, unknown> = {}): never {
    const data = { error: { code, message, ...extra } } as unknown as ApiErrorBody;
    throw new AxiosError(message, String(status), config, {}, { data, status, statusText: '', headers: {}, config });
  }
  private ok<T>(config: InternalAxiosRequestConfig, data: T, status = 200) {
    // A copy, as over the wire: the screen's cached rows must not change when the fake's own rows do.
    return { data: structuredClone(data), status, statusText: 'OK', headers: {}, config, request: {} };
  }
  private now(): string {
    this.clock += 1;
    return new Date(Date.UTC(2026, 5, 1, 12, 0, this.clock)).toISOString();
  }
  private list(): AdminSponsorListDto {
    const items = [...this.sponsors].sort((a, b) => a.name.localeCompare(b.name));
    return { items, contact: this.contact, contactVersion: this.contactVersion };
  }
  private check(config: InternalAxiosRequestConfig, body: CreateSponsorRequest, selfId?: string): CreateSponsorRequest {
    const fieldErrors: Record<string, string[]> = {};
    const clean = { ...body };
    for (const k of ['name', 'department', 'title'] as const) {
      clean[k] = String(body[k] ?? '').trim();
      if (clean[k].length < 1 || clean[k].length > 120) fieldErrors[k] = ['Use 1 to 120 characters.'];
    }
    clean.email = String(body.email ?? '').trim();
    if (!EMAIL.test(clean.email) || clean.email.length > 254) fieldErrors['email'] = ['Enter a valid email address.'];
    if (Object.keys(fieldErrors).length > 0) this.fail(config, 400, 'VALIDATION', 'Some details are not valid.', { fieldErrors });
    const other = this.sponsors.find((s) => s.id !== selfId && s.email.toLowerCase() === clean.email.toLowerCase());
    if (other) this.fail(config, 409, 'DUPLICATE_EMAIL', `${clean.email} is already used by ${other.name}. Each sponsor needs a different email.`);
    return clean;
  }

  private async handle(config: InternalAxiosRequestConfig) {
    const method = (config.method ?? 'get').toUpperCase();
    const path = (config.url ?? '').replace(/^\/api/, '').split('?')[0] ?? '';
    const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
    this.calls.push({ method, path, body });
    if (method === 'GET' && path === '/me') return this.ok(config, this.me);
    if (!path.startsWith('/admin/')) this.fail(config, 404, 'NOT_FOUND', `fake: no route ${method} ${path}`);
    if (!this.me.roles.includes('admin')) this.fail(config, 403, 'FORBIDDEN', 'This is for administrators.');

    if (method === 'GET' && path === '/admin/sponsors') {
      if (this.failList) {
        this.failList = false;
        this.fail(config, 500, 'INTERNAL', 'The list could not be read.');
      }
      return this.ok(config, this.list());
    }
    if (method === 'POST' && path === '/admin/sponsors') {
      if (this.failWrite) {
        this.failWrite = false;
        this.fail(config, 500, 'INTERNAL', 'The sponsor could not be saved.');
      }
      const clean = this.check(config, body as CreateSponsorRequest);
      const id = `sp${this.sponsors.length + 1}`;
      const at = this.now();
      const row: AdminSponsorDto = { id, ...clean, updatedAt: at, updatedByName: ACTOR, version: 1 };
      this.sponsors.push(row);
      this.events.set(id, [{ kind: 'added', fields: [], byName: ACTOR, at }]);
      return this.ok(config, row, 201);
    }
    let m = /^\/admin\/sponsors\/([^/]+)\/history$/.exec(path);
    if (method === 'GET' && m) {
      if (!this.sponsors.some((s) => s.id === m![1])) this.fail(config, 404, 'NOT_FOUND', 'There is no such sponsor.');
      const items = [...(this.events.get(m[1]!) ?? [])].reverse();
      return this.ok(config, { items } satisfies SponsorHistoryDto);
    }
    m = /^\/admin\/sponsors\/([^/]+)$/.exec(path);
    if (method === 'PUT' && m) {
      const s = this.sponsors.find((x) => x.id === m![1]);
      if (!s) this.fail(config, 404, 'NOT_FOUND', 'There is no such sponsor.');
      if (this.failWrite) {
        this.failWrite = false;
        this.fail(config, 500, 'INTERNAL', 'The sponsor could not be saved.');
      }
      const req = body as UpdateSponsorRequest;
      if (req.expectedVersion !== s.version) this.fail(config, 409, 'CONFLICT', 'Someone else changed this sponsor.', { entity: 'sponsor', currentVersion: s.version });
      const clean = this.check(config, req, s.id);
      const changed = FIELDS.filter((f) => clean[f] !== s[f]);
      const at = this.now();
      const log = this.events.get(s.id) ?? [];
      if (changed.length > 0) log.push({ kind: 'changed', fields: [...changed], byName: ACTOR, at });
      if (clean.active !== s.active) log.push({ kind: clean.active ? 'reactivated' : 'deactivated', fields: [], byName: ACTOR, at });
      this.events.set(s.id, log);
      Object.assign(s, clean, { updatedAt: at, updatedByName: ACTOR, version: s.version + 1 });
      return this.ok(config, s);
    }
    if (method === 'PUT' && path === '/admin/settings/intake-contact') {
      const req = body as PutIntakeContactRequest;
      if (req.expectedVersion !== this.contactVersion) this.fail(config, 409, 'CONFLICT', 'Someone else changed this contact.', { entity: 'setting', currentVersion: this.contactVersion });
      if (req.contact !== null) {
        const fieldErrors: Record<string, string[]> = {};
        if (req.contact.name.trim().length < 1 || req.contact.name.trim().length > 120) fieldErrors['name'] = ['Use 1 to 120 characters.'];
        if (!EMAIL.test(req.contact.email.trim())) fieldErrors['email'] = ['Enter a valid email address.'];
        if (Object.keys(fieldErrors).length > 0) this.fail(config, 400, 'VALIDATION', 'Some details are not valid.', { fieldErrors });
      }
      this.contact = req.contact === null ? null : { name: req.contact.name.trim(), email: req.contact.email.trim() };
      this.contactVersion += 1;
      return this.ok(config, { contact: this.contact, version: this.contactVersion });
    }
    this.fail(config, 404, 'NOT_FOUND', `fake: no route ${method} ${path}`);
  }
}
