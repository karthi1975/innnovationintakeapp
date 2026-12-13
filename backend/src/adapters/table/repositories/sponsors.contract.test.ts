// Contract suites for `SponsorStore` and `SettingsStore` (ARCH-approved-sponsors section 6). One suite runs against the
// table adapters over `MemoryItemTable`, over DynamoDB Local (skipped unless DYNAMODB_LOCAL_ENDPOINT is set) and against
// the in-memory fake the route tests use.
import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError } from '@intake/shared/ports/errors';
import { DuplicateEmailError, type SettingsStore, type SponsorActor, type SponsorInput, type SponsorStore } from '@intake/shared/ports/sponsors';
import { DYNAMO_ENDPOINT, freshDynamoTable, guardToDynamoLocal } from '../../../../test/contracts/dynamoEnv.ts';
import { MemoryItemTable } from '../../../../test/fakes/memoryItemTable.ts';
import { MemorySettingsStore, MemorySponsorStore } from '../../../../test/fakes/memorySponsors.ts';
import { SequenceIds } from '../../../../test/helpers/fakes.ts';
import { TableSettingsRepository } from './TableSettingsRepository.ts';
import { TableSponsorRepository, SPONSOR_PAGE_SIZE } from './TableSponsorRepository.ts';

interface Env {
  sponsors: SponsorStore;
  settings: SettingsStore;
  dispose: () => Promise<void>;
}

const ada: SponsorActor = { oid: 'oid-ada', name: 'Ada Admin' };
const bo: SponsorActor = { oid: 'oid-bo', name: 'Bo Admin' };
const T1 = '2026-03-01T09:00:00.000Z';
const T2 = '2026-03-01T10:00:00.000Z';
const T3 = '2026-03-01T11:00:00.000Z';
const input = (over: Partial<SponsorInput> = {}): SponsorInput => ({ name: 'Sam Example', email: 'sam@example.org', department: 'Dept A', title: 'Chair', active: true, ...over });

export function runSponsorContract(name: string, make: () => Promise<Env>): void {
  describe(`sponsor and settings stores on ${name}`, () => {
    let env: Env;
    let store: SponsorStore;
    let settings: SettingsStore;
    beforeEach(async () => {
      env = await make();
      store = env.sponsors;
      settings = env.settings;
      return () => env.dispose();
    });

    it('create stores version 1 with actor and times, get returns it, an unknown id is null', async () => {
      const made = await store.create({ id: 'S1', ...input() }, ada, T1);
      expect(made).toEqual({ id: 'S1', ...input(), emailKey: 'sam@example.org', createdAt: T1, createdBy: ada, updatedAt: T1, updatedBy: ada, version: 1 });
      expect(await store.get('S1')).toEqual(made);
      expect(await store.get('NOPE')).toBeNull();
    });

    it('derives the email key from the trimmed, lower-cased email and keeps the email as entered', async () => {
      const made = await store.create({ id: 'S1', ...input({ email: '  Sam@Example.ORG ' }) }, ada, T1);
      expect(made.emailKey).toBe('sam@example.org');
      expect(made.email).toBe('  Sam@Example.ORG ');
    });

    it('keeps sample when set', async () => {
      expect((await store.create({ id: 'S1', ...input({ sample: true }) }, ada, T1)).sample).toBe(true);
    });

    it('creating an existing id conflicts on "sponsor"', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      const err = await store.create({ id: 'S1', ...input({ email: 'other@example.org' }) }, ada, T2).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ConflictError);
      expect(err).toMatchObject({ message: 'conflict on sponsor' });
    });

    it('a duplicate email (any case, any spacing) is refused with the other name, and nothing is stored', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      const err = await store.create({ id: 'S2', ...input({ name: 'Second', email: ' SAM@example.org' }) }, ada, T2).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(DuplicateEmailError);
      expect((err as DuplicateEmailError).otherName).toBe('Sam Example');
      expect(await store.get('S2')).toBeNull();
      expect(await store.history('S2')).toEqual([]);
    });

    it('update bumps the version, keeps the creation fields and returns the stored record', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      const next = await store.update('S1', 1, input({ title: 'Dean' }), bo, T2);
      expect(next).toMatchObject({ id: 'S1', title: 'Dean', version: 2, createdAt: T1, createdBy: ada, updatedAt: T2, updatedBy: bo });
      expect(await store.get('S1')).toEqual(next);
    });

    it('update of an unknown id returns null', async () => {
      expect(await store.update('NOPE', 1, input(), ada, T1)).toBeNull();
    });

    it('update with a stale version conflicts with the current version and changes nothing', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      await store.update('S1', 1, input({ title: 'Dean' }), ada, T2);
      const err = await store.update('S1', 1, input({ title: 'Other' }), ada, T3).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ConflictError);
      expect(err).toMatchObject({ message: 'conflict on sponsor', currentVersion: 2 });
      expect((await store.get('S1'))?.title).toBe('Dean');
      expect(await store.history('S1')).toHaveLength(2);
    });

    it('an email change frees the old email and takes the new one', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      await store.update('S1', 1, input({ email: 'new@example.org' }), ada, T2);
      expect((await store.get('S1'))?.emailKey).toBe('new@example.org');
      await store.create({ id: 'S2', ...input({ name: 'Taker', email: 'sam@example.org' }) }, ada, T3);
      await expect(store.create({ id: 'S3', ...input({ name: 'Third', email: 'NEW@example.org' }) }, ada, T3)).rejects.toBeInstanceOf(DuplicateEmailError);
    });

    it('an update to another sponsor\'s email is refused with that name and changes nothing', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      await store.create({ id: 'S2', ...input({ name: 'Second', email: 'two@example.org' }) }, ada, T1);
      const err = await store.update('S2', 1, input({ name: 'Second', email: 'SAM@example.org' }), ada, T2).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(DuplicateEmailError);
      expect((err as DuplicateEmailError).otherName).toBe('Sam Example');
      expect(await store.get('S2')).toMatchObject({ email: 'two@example.org', version: 1 });
      await expect(store.create({ id: 'S3', ...input({ name: 'T', email: 'two@example.org' }) }, ada, T2)).rejects.toBeInstanceOf(DuplicateEmailError);
    });

    it('changing only the case of one\'s own email is allowed', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      expect(await store.update('S1', 1, input({ email: 'Sam@Example.org' }), ada, T2)).toMatchObject({ email: 'Sam@Example.org', emailKey: 'sam@example.org', version: 2 });
    });

    it('history is oldest first and names fields, never values', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      await store.update('S1', 1, input({ title: 'Dean', department: 'Dept B' }), bo, T2);
      await store.update('S1', 2, input({ title: 'Dean', department: 'Dept B', active: false }), ada, T3);
      await store.update('S1', 3, input({ title: 'Dean', department: 'Dept B', active: true }), bo, '2026-03-01T12:00:00.000Z');
      const events = await store.history('S1');
      expect(events.map((e) => e.kind)).toEqual(['added', 'changed', 'deactivated', 'reactivated']);
      expect(events.map((e) => e.at)).toEqual([T1, T2, T3, '2026-03-01T12:00:00.000Z']);
      expect(events[1]).toEqual({ sponsorId: 'S1', kind: 'changed', fields: ['department', 'title'], actor: bo, at: T2 });
      expect(events[2]?.fields).toEqual(['active']);
      expect(JSON.stringify(events)).not.toContain('Dean');
      expect(await store.history('OTHER')).toEqual([]);
    });

    it('one save that changes the title and the status is recorded as two events, so the field change is not lost', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      await store.update('S1', 1, input({ title: 'Dean', active: false }), bo, T2);
      const events = await store.history('S1');
      expect(events.map((e) => [e.kind, e.fields])).toEqual([['added', []], ['changed', ['title']], ['deactivated', ['active']]]);
      expect(events[1]?.at).toBe(T2);
      expect(events[2]?.at).toBe(T2);
    });

    it('history keeps two events at the same instant in the order they were written', async () => {
      await store.create({ id: 'S1', ...input() }, ada, T1);
      await store.update('S1', 1, input({ title: 'A' }), ada, T2);
      await store.update('S1', 2, input({ title: 'B' }), ada, T2);
      expect((await store.history('S1')).map((e) => e.kind)).toEqual(['added', 'changed', 'changed']);
    });

    it('list returns active and inactive, ordered by name ignoring case then id', async () => {
      await store.create({ id: 'S3', ...input({ name: 'zed', email: 'z@example.org' }) }, ada, T1);
      await store.create({ id: 'S2', ...input({ name: 'Amy', email: 'a2@example.org', active: false }) }, ada, T1);
      await store.create({ id: 'S1', ...input({ name: 'amy', email: 'a1@example.org' }) }, ada, T1);
      await store.create({ id: 'S4', ...input({ name: 'Bea', email: 'b@example.org' }) }, ada, T1);
      expect((await store.list()).map((s) => s.id)).toEqual(['S1', 'S2', 'S4', 'S3']);
      expect(await store.update('S4', 1, input({ name: 'Bea', email: 'b@example.org', active: false }), ada, T2)).toMatchObject({ active: false });
      expect(await store.list()).toHaveLength(4);
    });

    it('list returns every sponsor when there are more than one page', async () => {
      const n = SPONSOR_PAGE_SIZE + 5;
      for (let i = 0; i < n; i += 1) await store.create({ id: `P${String(i).padStart(4, '0')}`, ...input({ name: `Person ${String(i).padStart(4, '0')}`, email: `p${i}@example.org` }) }, ada, T1);
      const all = await store.list();
      expect(all).toHaveLength(n);
      expect(all[0]?.id).toBe('P0000');
      expect(all[n - 1]?.id).toBe(`P${String(n - 1).padStart(4, '0')}`);
    }, 60_000);

    it('the intake contact setting is version 0 with no contact until written', async () => {
      expect(await settings.getIntakeContact()).toEqual({ contact: null, version: 0 });
    });

    it('the setting is written at version 1, then 2; a stale or first-write mismatch conflicts on "setting"', async () => {
      const contact = { name: 'Intake team', email: 'intake@example.org', role: 'Help' };
      const first = await settings.putIntakeContact(contact, 0, ada, T1);
      expect(first).toEqual({ contact, version: 1, updatedAt: T1, updatedBy: ada });
      expect(await settings.getIntakeContact()).toEqual(first);
      const err = await settings.putIntakeContact(null, 0, bo, T2).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ConflictError);
      expect(err).toMatchObject({ message: 'conflict on setting', currentVersion: 1 });
      const second = await settings.putIntakeContact(null, 1, bo, T2);
      expect(second).toEqual({ contact: null, version: 2, updatedAt: T2, updatedBy: bo });
      expect(await settings.getIntakeContact()).toEqual(second);
      await expect(settings.putIntakeContact(contact, 5, ada, T3)).rejects.toMatchObject({ message: 'conflict on setting', currentVersion: 2 });
    });
  });
}

async function onTable(table: MemoryItemTable): Promise<Env> {
  return { sponsors: new TableSponsorRepository(table, new SequenceIds('SPE')), settings: new TableSettingsRepository(table), dispose: async () => undefined };
}

runSponsorContract('the table adapters over MemoryItemTable', async () => onTable(new MemoryItemTable()));
runSponsorContract('the in-memory fake', async () => ({ sponsors: new MemorySponsorStore(), settings: new MemorySettingsStore(), dispose: async () => undefined }));

describe.skipIf(!DYNAMO_ENDPOINT)('DynamoDB Local', () => {
  guardToDynamoLocal();
  runSponsorContract('the table adapters over DynamoDB Local', async () => {
    const { table, dispose } = await freshDynamoTable();
    return { sponsors: new TableSponsorRepository(table, new SequenceIds('SPD')), settings: new TableSettingsRepository(table), dispose };
  });
});
