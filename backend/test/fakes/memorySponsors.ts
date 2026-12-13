// In-memory `SponsorStore` and `SettingsStore` for route and use-case tests (ARCH-approved-sponsors section 6). They keep
// the contract of the ports (suite: src/adapters/table/repositories/sponsors.contract.test.ts) without a table.
import { ConflictError } from '@intake/shared/ports/errors';
import type { Contact } from '@intake/shared/definitions/doors';
import type { IsoTimestamp } from '@intake/shared/ports/models';
import {
  DuplicateEmailError,
  sponsorEventsFor,
  type IntakeContactSetting,
  type SettingsStore,
  type SponsorActor,
  type SponsorEvent,
  type SponsorInput,
  type SponsorRecord,
  type SponsorStore,
} from '@intake/shared/ports/sponsors';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const emailKeyOf = (email: string): string => email.trim().toLowerCase();
const FIELDS = ['name', 'email', 'department', 'title', 'active'] as const;

export class MemorySponsorStore implements SponsorStore {
  private readonly sponsors = new Map<string, SponsorRecord>();
  private readonly events = new Map<string, SponsorEvent[]>();

  async list(): Promise<SponsorRecord[]> {
    return clone([...this.sponsors.values()]).sort((a, b) => {
      const x = a.name.toLowerCase();
      const y = b.name.toLowerCase();
      return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }

  async get(id: string): Promise<SponsorRecord | null> {
    const s = this.sponsors.get(id);
    return s ? clone(s) : null;
  }

  private holderOf(emailKey: string, except?: string): SponsorRecord | undefined {
    return [...this.sponsors.values()].find((s) => s.emailKey === emailKey && s.id !== except);
  }

  async create(input: SponsorInput & { id: string }, actor: SponsorActor, at: IsoTimestamp): Promise<SponsorRecord> {
    if (this.sponsors.has(input.id)) throw new ConflictError('sponsor');
    const emailKey = emailKeyOf(input.email);
    const holder = this.holderOf(emailKey);
    if (holder) throw new DuplicateEmailError(holder.name);
    const record: SponsorRecord = { ...input, emailKey, createdAt: at, createdBy: actor, updatedAt: at, updatedBy: actor, version: 1 };
    this.sponsors.set(record.id, clone(record));
    this.events.set(record.id, [{ sponsorId: record.id, kind: 'added', fields: [], actor, at }]);
    return clone(record);
  }

  async update(id: string, expectedVersion: number, patch: SponsorInput, actor: SponsorActor, at: IsoTimestamp): Promise<SponsorRecord | null> {
    const current = this.sponsors.get(id);
    if (!current) return null;
    if (current.version !== expectedVersion) throw new ConflictError('sponsor', current.version);
    const emailKey = emailKeyOf(patch.email);
    const holder = this.holderOf(emailKey, id);
    if (holder) throw new DuplicateEmailError(holder.name);
    const { sample: _s, ...rest } = patch;
    void _s;
    const sample = patch.sample ?? current.sample;
    const next: SponsorRecord = { ...current, ...rest, emailKey, updatedAt: at, updatedBy: actor, version: expectedVersion + 1 };
    if (sample) next.sample = true;
    else delete next.sample;
    this.sponsors.set(id, clone(next));
    this.events.set(id, [...(this.events.get(id) ?? []), ...sponsorEventsFor(id, FIELDS.filter((f) => current[f] !== next[f]), next.active, current.active, actor, at)]);
    return clone(next);
  }

  async history(id: string): Promise<SponsorEvent[]> {
    return clone(this.events.get(id) ?? []);
  }
}

export class MemorySettingsStore implements SettingsStore {
  private setting: IntakeContactSetting = { contact: null, version: 0 };

  async getIntakeContact(): Promise<IntakeContactSetting> {
    return clone(this.setting);
  }

  async putIntakeContact(contact: Contact | null, expectedVersion: number, actor: SponsorActor, at: IsoTimestamp): Promise<IntakeContactSetting> {
    if (this.setting.version !== expectedVersion) throw new ConflictError('setting', this.setting.version);
    this.setting = { contact, ...(this.setting.sample ? { sample: true as const } : {}), version: expectedVersion + 1, updatedAt: at, updatedBy: actor };
    return clone(this.setting);
  }
}
