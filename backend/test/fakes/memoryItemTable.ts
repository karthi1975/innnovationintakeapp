// In-memory `ItemTable` for AUTOMATED UNIT TESTS ONLY (ARCH ADR-4). It is never used by the local
// run or a deployed stage. The contract suites hold it to the same behaviour as DynamoDB Local.
import {
  InvalidCursorError,
  TransactionCancelledError,
  type CancelReason,
  type Condition,
  type CountArgs,
  type ItemKey,
  type ItemTable,
  type QueryArgs,
  type QueryResult,
  type TableItem,
  type TransactOp,
} from '../../src/adapters/table/ItemTable.ts';
import { gsiByName, type GsiDescription } from '../../src/adapters/table/schema.ts';

const MAX_TRANSACT_OPS = 100;
const idOf = (k: ItemKey): string => `${k.pk}\u0000${k.sk}`;
/** Stored items hold no `undefined` and share nothing with the caller, as with a real table. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** A GSI returns the table keys, its own keys and its projected attributes only (INCLUDE projection). */
function project(item: TableItem, gsi: GsiDescription): TableItem {
  const keep = new Set<string>(['pk', 'sk', gsi.pk, gsi.sk, ...gsi.projectedAttributes]);
  return Object.fromEntries(Object.entries(item).filter(([k]) => keep.has(k))) as TableItem;
}
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function decodeOrder(cursor: string): [string, string, string] {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (Array.isArray(value) && value.length === 3 && value.every((v) => typeof v === 'string')) return value as [string, string, string];
  } catch {
    /* fall through */
  }
  throw new InvalidCursorError();
}

export class MemoryItemTable implements ItemTable {
  private readonly items = new Map<string, TableItem>();

  clear(): void {
    this.items.clear();
  }

  async get(key: ItemKey): Promise<TableItem | null> {
    const found = this.items.get(idOf(key));
    return found ? plain(found) : null;
  }

  private matching(args: CountArgs): { order: [string, string, string]; item: TableItem }[] {
    const gsi = args.index ? gsiByName(args.index) : undefined;
    if (gsi && args.consistent) throw new Error('consistent reads are not supported on a global secondary index');
    const out: { order: [string, string, string]; item: TableItem }[] = [];
    for (const item of this.items.values()) {
      const pk = gsi ? item[gsi.pk] : item.pk;
      const sk = gsi ? item[gsi.sk] : item.sk;
      if (typeof pk !== 'string' || typeof sk !== 'string' || pk !== args.pk) continue;
      if (args.sk) {
        if ('beginsWith' in args.sk) {
          if (!sk.startsWith(args.sk.beginsWith)) continue;
        } else if (sk < args.sk.between[0] || sk > args.sk.between[1]) continue;
      }
      out.push({ order: [sk, item.pk, item.sk], item });
    }
    const forward = args.forward !== false;
    out.sort((a, b) => (forward ? 1 : -1) * (cmp(a.order[0], b.order[0]) || cmp(a.order[1], b.order[1]) || cmp(a.order[2], b.order[2])));
    return out;
  }

  async query(args: QueryArgs): Promise<QueryResult> {
    if (args.limit !== undefined && args.limit < 1) throw new Error('limit must be at least 1');
    const forward = args.forward !== false;
    let rows = this.matching(args);
    if (args.cursor) {
      const after = decodeOrder(args.cursor);
      rows = rows.filter((r) => {
        const c = cmp(r.order[0], after[0]) || cmp(r.order[1], after[1]) || cmp(r.order[2], after[2]);
        return forward ? c > 0 : c < 0;
      });
    }
    const want = args.limit;
    const page = want === undefined ? rows : rows.slice(0, want);
    const gsi = args.index ? gsiByName(args.index) : undefined;
    const items = page.map((r) => (gsi ? project(plain(r.item), gsi) : plain(r.item)));
    const last = page[page.length - 1];
    if (want !== undefined && rows.length > want && last) {
      return { items, cursor: Buffer.from(JSON.stringify(last.order)).toString('base64url') };
    }
    return { items };
  }

  async count(args: CountArgs): Promise<number> {
    return this.matching(args).length;
  }

  private check(condition: Condition | undefined, existing: TableItem | undefined): CancelReason {
    if (!condition) return 'none';
    let pass: boolean;
    switch (condition.kind) {
      case 'notExists':
        pass = existing === undefined;
        break;
      case 'versionEquals':
        pass = existing !== undefined && existing[condition.attribute ?? 'version'] === condition.value;
        break;
      case 'attrEquals':
        pass = existing !== undefined && existing[condition.attribute] === condition.value;
        break;
      case 'counterEquals':
        pass = ((existing?.[condition.attribute] as number | undefined) ?? 0) === condition.value;
        break;
      case 'notExistsOrExpired': {
        const ttl = existing?.['ttl'];
        pass = existing === undefined || (typeof ttl === 'number' && ttl <= condition.nowEpochSeconds);
        break;
      }
    }
    return pass ? 'none' : 'conditionFailed';
  }

  async transact(ops: readonly TransactOp[]): Promise<void> {
    if (ops.length === 0) return;
    if (ops.length > MAX_TRANSACT_OPS) throw new Error(`a transaction holds at most ${MAX_TRANSACT_OPS} operations`);
    const keyOf = (op: TransactOp): ItemKey => (op.kind === 'put' ? op.item : op.key);
    const seen = new Set<string>();
    for (const op of ops) {
      const key = keyOf(op);
      if (typeof key.pk !== 'string' || typeof key.sk !== 'string' || key.pk === '' || key.sk === '') throw new Error('every item needs a non-empty string pk and sk');
      if (seen.has(idOf(key))) throw new Error('Transaction request cannot include multiple operations on one item');
      seen.add(idOf(key));
    }
    const reasons = ops.map((op) => {
      const existing = this.items.get(idOf(keyOf(op)));
      return this.check(op.condition, existing);
    });
    if (reasons.some((r) => r !== 'none')) throw new TransactionCancelledError(reasons);
    for (const op of ops) {
      switch (op.kind) {
        case 'put':
          this.items.set(idOf(op.item), plain(op.item));
          break;
        case 'delete':
          this.items.delete(idOf(op.key));
          break;
        case 'conditionCheck':
          break;
        case 'increment': {
          const cur = this.items.get(idOf(op.key)) ?? { pk: op.key.pk, sk: op.key.sk };
          const prev = cur[op.attribute];
          this.items.set(idOf(op.key), { ...cur, [op.attribute]: (typeof prev === 'number' ? prev : 0) + op.by });
          break;
        }
      }
    }
  }

  async increment(key: ItemKey, attribute: string, by: number): Promise<number> {
    const cur = this.items.get(idOf(key)) ?? { pk: key.pk, sk: key.sk };
    const prev = cur[attribute];
    const next = (typeof prev === 'number' ? prev : 0) + by;
    this.items.set(idOf(key), { ...cur, [attribute]: next });
    return next;
  }
}
