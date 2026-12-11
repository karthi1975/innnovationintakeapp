// `DoorStore` over the table (ARCH-door-requirements section 3.6, ADR-D3). Every write is ONE transaction: the request
// root must not have moved (checked, never bumped), the door item is conditioned on its own version, and the history
// events are written with a not-exists guard. A snapshot is conditioned on not existing.
import { ConflictError } from '@intake/shared/ports/errors';
import type { DoorAnswersWrite, DoorProgressWrite, DoorState, DoorStore } from '@intake/shared/ports/doors';
import type { HistoryEvent, SubmissionAggregate } from '@intake/shared/ports/models';
import type { DocumentSnapshot, DoorAnswersState, RequirementProgress } from '@intake/shared/engine/doors/types';
import { TransactionCancelledError, type Condition, type ItemKey, type ItemTable, type TableItem, type TransactOp } from '../ItemTable.ts';
import { doorAnswersFromItem, doorAnswersItem, doorRequirementFromItem, doorRequirementItem, emptyDoorAnswers, snapshotFromItem, snapshotItem } from '../mappers/doors.ts';
import { keys } from '../mappers/keys.ts';
import { eventItem } from '../mappers/submissions.ts';

const own = (expectedVersion: number): Condition => (expectedVersion === 0 ? { kind: 'notExists' } : { kind: 'versionEquals', value: expectedVersion });

async function pagedQuery(table: ItemTable, args: Parameters<ItemTable['query']>[0]): Promise<TableItem[]> {
  const out: TableItem[] = [];
  let cursor: string | undefined;
  do {
    const r = await table.query({ ...args, ...(cursor ? { cursor } : {}) });
    out.push(...r.items);
    cursor = r.cursor;
  } while (cursor);
  return out;
}

export class TableDoorRepository implements DoorStore {
  constructor(private readonly table: ItemTable) {}

  async load(submissionId: string): Promise<DoorState> {
    const pk = keys.submissionPk(submissionId);
    const [doorItems, snapItems] = await Promise.all([
      pagedQuery(this.table, { pk, sk: { beginsWith: keys.doorPrefix }, consistent: true }),
      // Newest first within a requirement, so the first one seen for each is its latest.
      pagedQuery(this.table, { pk, sk: { beginsWith: keys.snapshotPrefix }, forward: false, consistent: true }),
    ]);
    const answersItem = doorItems.find((i) => i.sk === keys.doorAnswers(submissionId).sk);
    const progress = doorItems.filter((i) => i.sk.startsWith(keys.doorRequirementPrefix)).map(doorRequirementFromItem);
    const latest = new Map<string, DocumentSnapshot>();
    for (const s of snapItems.map(snapshotFromItem)) {
      const have = latest.get(s.requirementId);
      if (!have || s.seq > have.seq) latest.set(s.requirementId, s);
    }
    return { answers: answersItem ? doorAnswersFromItem(answersItem) : emptyDoorAnswers(), progress, snapshots: [...latest.values()] };
  }

  async putAnswers(root: SubmissionAggregate, write: DoorAnswersWrite, events: HistoryEvent[]): Promise<DoorAnswersState> {
    const next: DoorAnswersState = { ...write.state, version: write.expectedVersion + 1 };
    await this.run(root, [{ kind: 'put', item: doorAnswersItem(root.id, next), condition: own(write.expectedVersion) }], events, keys.doorAnswers(root.id));
    return next;
  }

  async putProgress(root: SubmissionAggregate, write: DoorProgressWrite, events: HistoryEvent[]): Promise<RequirementProgress> {
    const next: RequirementProgress = { ...write.progress, version: write.expectedVersion + 1 };
    const key = keys.doorRequirement(root.id, next.requirementId);
    await this.run(root, [{ kind: 'put', item: doorRequirementItem(root.id, next), condition: own(write.expectedVersion) }], events, key);
    return next;
  }

  async putSnapshot(root: SubmissionAggregate, snapshot: DocumentSnapshot, events: HistoryEvent[]): Promise<DocumentSnapshot> {
    await this.run(root, [{ kind: 'put', item: snapshotItem(root.id, snapshot), condition: { kind: 'notExists' } }], events, undefined);
    return snapshot;
  }

  async listSnapshots(submissionId: string, requirementId: string): Promise<DocumentSnapshot[]> {
    const items = await pagedQuery(this.table, { pk: keys.submissionPk(submissionId), sk: { beginsWith: keys.snapshotRequirementPrefix(requirementId) }, forward: false, consistent: true });
    return items.map(snapshotFromItem).filter((s) => s.requirementId === requirementId);
  }

  async getSnapshot(submissionId: string, requirementId: string, seq: number): Promise<DocumentSnapshot | null> {
    const item = await this.table.get(keys.snapshot(submissionId, requirementId, seq), { consistent: true });
    return item ? snapshotFromItem(item) : null;
  }

  private async run(root: SubmissionAggregate, writes: TransactOp[], events: HistoryEvent[], doorKey: ItemKey | undefined): Promise<void> {
    for (const e of events) if (e.submissionId !== root.id) throw new Error('history event belongs to another submission');
    const ops: TransactOp[] = [
      // The request must not have moved (a stage change, a closed review), but its version is NOT bumped.
      { kind: 'conditionCheck', key: keys.root(root.id), condition: { kind: 'versionEquals', value: root.version } },
      ...writes,
      ...events.map((e): TransactOp => ({ kind: 'put', item: eventItem(e), condition: { kind: 'notExists' } })),
    ];
    try {
      await this.table.transact(ops);
    } catch (error) {
      if (!(error instanceof TransactionCancelledError) || !error.reasons.includes('conditionFailed')) throw error;
      const current = doorKey ? await this.table.get(doorKey, { consistent: true }) : null;
      throw new ConflictError('doors', current && typeof current['version'] === 'number' ? current['version'] : undefined);
    }
  }
}
