// `SponsorStore` over the table (ARCH-approved-sponsors 3.1). Every write is ONE transaction: the sponsor item (guarded by
// `notExists` or its version), the unique-email guard items, and the history event. Nothing is ever deleted except an old
// email guard, in the same transaction that takes the new one.
import { ConflictError } from '@intake/shared/ports/errors';
import type { IdGenerator, IsoTimestamp } from '@intake/shared/ports/index';
import { DuplicateEmailError, sponsorEventsFor, type SponsorActor, type SponsorEvent, type SponsorInput, type SponsorRecord, type SponsorStore } from '@intake/shared/ports/sponsors';
import { TransactionCancelledError, type ItemTable, type TableItem, type TransactOp } from '../ItemTable.ts';
import { keys } from '../mappers/keys.ts';
import { emailGuardItem, sponsorEventFromItem, sponsorEventItem, sponsorFromItem, sponsorItem } from '../mappers/sponsors.ts';

/** Items per page when listing; `list` follows every cursor, so the number only bounds one round trip. */
export const SPONSOR_PAGE_SIZE = 100;

export const emailKeyOf = (email: string): string => email.trim().toLowerCase();

const byName = (a: SponsorRecord, b: SponsorRecord): number => {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

const FIELDS = ['name', 'email', 'department', 'title', 'active'] as const;

export class TableSponsorRepository implements SponsorStore {
  constructor(
    private readonly table: ItemTable,
    private readonly ids: IdGenerator,
  ) {}

  async list(): Promise<SponsorRecord[]> {
    const out: TableItem[] = [];
    let cursor: string | undefined;
    do {
      const r = await this.table.query({ pk: keys.sponsorsPk, sk: { beginsWith: keys.sponsorPrefix }, limit: SPONSOR_PAGE_SIZE, consistent: true, ...(cursor ? { cursor } : {}) });
      out.push(...r.items);
      cursor = r.cursor;
    } while (cursor);
    return out.map(sponsorFromItem).sort(byName);
  }

  async get(id: string): Promise<SponsorRecord | null> {
    const item = await this.table.get(keys.sponsor(id), { consistent: true });
    return item ? sponsorFromItem(item) : null;
  }

  async create(input: SponsorInput & { id: string }, actor: SponsorActor, at: IsoTimestamp): Promise<SponsorRecord> {
    const record: SponsorRecord = { ...input, emailKey: emailKeyOf(input.email), createdAt: at, createdBy: actor, updatedAt: at, updatedBy: actor, version: 1 };
    const event: SponsorEvent = { sponsorId: record.id, kind: 'added', fields: [], actor, at };
    try {
      await this.table.transact([
        { kind: 'put', item: sponsorItem(record), condition: { kind: 'notExists' } },
        { kind: 'put', item: emailGuardItem(record.emailKey, record.id), condition: { kind: 'notExists' } },
        { kind: 'put', item: sponsorEventItem(event, this.ids.ulid()), condition: { kind: 'notExists' } },
      ]);
    } catch (error) {
      if (!(error instanceof TransactionCancelledError)) throw error;
      if (error.reasons[0] === 'conditionFailed') throw new ConflictError('sponsor');
      if (error.reasons[1] === 'conditionFailed') throw await this.duplicate(record.emailKey, error);
      throw error;
    }
    return record;
  }

  async update(id: string, expectedVersion: number, patch: SponsorInput, actor: SponsorActor, at: IsoTimestamp): Promise<SponsorRecord | null> {
    const current = await this.get(id);
    if (!current) return null;
    if (current.version !== expectedVersion) throw new ConflictError('sponsor', current.version);
    const sample = patch.sample ?? current.sample;
    const { sample: _s, ...rest } = patch;
    void _s;
    const next: SponsorRecord = {
      ...current,
      ...rest,
      ...(sample ? { sample: true as const } : {}),
      emailKey: emailKeyOf(patch.email),
      updatedAt: at,
      updatedBy: actor,
      version: expectedVersion + 1,
    };
    if (!sample) delete next.sample;
    // A save that changes the status and other boxes is two events, so the field change is not hidden behind "Made inactive".
    const events = sponsorEventsFor(id, FIELDS.filter((f) => current[f] !== next[f]), next.active, current.active, actor, at);
    const ops: TransactOp[] = [{ kind: 'put', item: sponsorItem(next), condition: { kind: 'versionEquals', value: expectedVersion } }];
    for (const event of events) ops.push({ kind: 'put', item: sponsorEventItem(event, this.ids.ulid()), condition: { kind: 'notExists' } });
    const moved = next.emailKey !== current.emailKey;
    if (moved) {
      ops.push(
        { kind: 'delete', key: keys.sponsorEmail(current.emailKey), condition: { kind: 'attrEquals', attribute: 'sponsorId', value: id } },
        { kind: 'put', item: emailGuardItem(next.emailKey, id), condition: { kind: 'notExists' } },
      );
    }
    try {
      await this.table.transact(ops);
    } catch (error) {
      if (!(error instanceof TransactionCancelledError)) throw error;
      if (error.reasons[0] === 'conditionFailed') throw new ConflictError('sponsor', (await this.get(id))?.version);
      if (moved && error.reasons[events.length + 2] === 'conditionFailed') throw await this.duplicate(next.emailKey, error);
      throw error;
    }
    return next;
  }

  async history(id: string): Promise<SponsorEvent[]> {
    const out: TableItem[] = [];
    let cursor: string | undefined;
    do {
      const r = await this.table.query({ pk: keys.sponsorsPk, sk: { beginsWith: keys.sponsorEventPrefix(id) }, consistent: true, ...(cursor ? { cursor } : {}) });
      out.push(...r.items);
      cursor = r.cursor;
    } while (cursor);
    return out.map(sponsorEventFromItem);
  }

  /** The error for a taken email: names the holder, or passes the original failure on if the holder cannot be found. */
  private async duplicate(emailKey: string, original: Error): Promise<Error> {
    const guard = await this.table.get(keys.sponsorEmail(emailKey), { consistent: true });
    const holder = guard && typeof guard['sponsorId'] === 'string' ? await this.get(guard['sponsorId']) : null;
    return holder ? new DuplicateEmailError(holder.name) : original;
  }
}
