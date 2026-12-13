import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ERROR_STATUS, type ApiErrorBody } from '../api/common.ts';
import type { MetadataEvent } from './logger.ts';
import { safeId, type MetadataLogger } from './logger.ts';
import { ConflictError, LlmError } from './errors.ts';
import type { SettingsStore, SponsorStore } from './index.ts';
import type { AdminSponsorDto, SponsorListDto } from '../api/sponsors.ts';

const PORTS = [
  'SubmissionReader', 'SubmissionWriter', 'DefinitionStore', 'DefinitionProvider', 'AttentionReader',
  'DashboardReader', 'AttachmentStore', 'BlobStore', 'AiJobStore', 'SuggestionStore', 'JobQueue',
  'LlmClient', 'Authenticator', 'DirectoryClient', 'SecretProvider', 'MetadataLogger', 'Clock', 'IdGenerator',
  'SponsorStore', 'SettingsStore',
];

describe('ports', () => {
  it('declares every ARCH port with a contract doc comment', () => {
    const dir = new URL('.', import.meta.url);
    const source = readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .map((f) => readFileSync(new URL(f, dir), 'utf8'))
      .join('\n');
    for (const name of PORTS) {
      const re = new RegExp(`\\*/\\s*\\nexport interface ${name}\\b`);
      expect(re.test(source), `${name} needs a doc comment`).toBe(true);
      expect(new RegExp(`/\\*\\*[^]*?Contract:[^]*?\\*/\\s*\\nexport interface ${name}\\b`).test(source), `${name} states a Contract`).toBe(true);
    }
  });

  it('lets a spy implement MetadataLogger', () => {
    const seen: MetadataEvent[] = [];
    const log: MetadataLogger = { info: (e) => seen.push(e), warn: (e) => seen.push(e), error: (e) => seen.push(e) };
    log.error({ kind: 'error', route: safeId('GET /api/me'.replace(' ', '_')), code: 'INTERNAL', errName: safeId('TypeError') });
    expect(seen).toHaveLength(1);
  });
});

describe('MetadataLogger events (type-level)', () => {
  it('rejects free text in any event', () => {
    const log: MetadataLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };
    // @ts-expect-error a plain string is not a SafeId
    log.error({ kind: 'error', route: 'a user wrote this answer', code: 'INTERNAL', errName: safeId('E') });
    // @ts-expect-error unknown free-text field
    log.info({ kind: 'request', route: safeId('GET_/api/me'), status: 200, latencyMs: 1, message: 'answer text' });
    // @ts-expect-error unknown event kind carrying text
    log.info({ kind: 'custom', text: 'prompt text' });
    // @ts-expect-error code is a closed union, not a string
    log.error({ kind: 'error', route: safeId('r'), code: 'any text here', errName: safeId('E') });
    // @ts-expect-error no generic payload field
    log.info({ kind: 'startup', stage: safeId('dev'), table: safeId('t'), payload: { a: 'b' } });
    expect(true).toBe(true);
  });

  it('has no string-typed field anywhere in the union', () => {
    type Values = MetadataEvent[keyof MetadataEvent];
    const plainStringAllowed: string extends Values ? true : false = false;
    expect(plainStringAllowed).toBe(false);
  });

  it('safeId rejects text at runtime', () => {
    expect(() => safeId('the idea is to sell data')).toThrow();
    expect(() => safeId('')).toThrow();
    expect(safeId('GET:/api/me')).toBe('GET:/api/me');
  });
});

describe('errors and envelope', () => {
  it('maps every code to a status and keeps the error body shape', () => {
    const body: ApiErrorBody = { error: { code: 'CONFLICT', message: 'stale', currentVersion: 4, entity: 'submission' } };
    expect(ERROR_STATUS[body.error.code]).toBe(409);
    expect(new ConflictError('submission', 3).currentVersion).toBe(3);
    expect(new LlmError('timeout').errorCode).toBe('timeout');
  });
});

describe('sponsor ports (type-level)', () => {
  it('lets a fake implement SponsorStore and SettingsStore, and maps to the DTOs', async () => {
    const actor = { oid: 'o1', name: 'Example Admin' };
    const record = { id: 's1', name: 'Example Sponsor', email: 'sponsor@example.org', emailKey: 'sponsor@example.org', department: 'Example Dept', title: 'Example Title', active: true, createdAt: 't', createdBy: actor, updatedAt: 't', updatedBy: actor, version: 1 };
    const store: SponsorStore = {
      list: async () => [record],
      get: async () => record,
      create: async () => record,
      update: async () => record,
      history: async () => [{ sponsorId: 's1', kind: 'added', fields: [], actor, at: 't' }],
    };
    const settings: SettingsStore = {
      getIntakeContact: async () => ({ contact: null, version: 0 }),
      putIntakeContact: async () => ({ contact: null, version: 1, updatedAt: 't', updatedBy: actor }),
    };
    expect((await store.list())[0]?.id).toBe('s1');
    expect((await settings.getIntakeContact()).version).toBe(0);
    const dto: AdminSponsorDto = { id: 's1', name: 'n', email: 'e@example.org', department: 'd', title: 't', active: true, updatedAt: 't', updatedByName: 'x', version: 1 };
    const list: SponsorListDto = { items: [{ id: 's1', name: 'n', email: 'e@example.org', department: 'd', title: 't' }], contact: null };
    expect(dto.version + list.items.length).toBe(2);
  });
});
