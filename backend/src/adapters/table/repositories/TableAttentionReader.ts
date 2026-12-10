// `AttentionReader` over GSI5 (ARCH "Attention list"). One key-condition query per target the
// caller has; never a scan, and never another person's targets.
import type { AttentionItem, AttentionPrincipal, AttentionReader, AttentionTarget } from '@intake/shared/ports/readers';
import type { ItemTable, TableItem } from '../ItemTable.ts';
import { keys } from '../mappers/keys.ts';

/** The roles that have a shared attention queue. `submitter` has none: its work is filed under the person. */
const QUEUE_ROLE = /^(?:ba|admin|domain:.+)$/;

export function targetsOf(principal: AttentionPrincipal): AttentionTarget[] {
  const roles = [...new Set(principal.roles.filter((r) => QUEUE_ROLE.test(r)))];
  return [`USER#${principal.oid}`, ...roles.map((r): AttentionTarget => `ROLE#${r}`)];
}

function toItem(target: AttentionTarget, item: TableItem): AttentionItem {
  const sk = String(item['gsi5sk']);
  const since = sk.slice(0, sk.lastIndexOf('#'));
  const typeId = typeof item['typeId'] === 'string' ? item['typeId'] : undefined;
  const title = typeof item['title'] === 'string' ? item['title'] : '';
  if (item.sk === 'DRAFT') {
    return { target, kind: 'definitionDraft', ...(typeId ? { typeId } : {}), since, title };
  }
  const submissionId = typeof item['id'] === 'string' ? item['id'] : undefined;
  const kind = item.sk.startsWith('AGG#DOMAIN#') ? 'domainReview' : item.sk.startsWith('FLAG#') ? 'misrouteFlag' : `submission:${String(item['stage'])}`;
  return { target, kind, ...(submissionId ? { submissionId } : {}), ...(typeId ? { typeId } : {}), since, title };
}

export class TableAttentionReader implements AttentionReader {
  constructor(private readonly table: ItemTable) {}

  async list(principal: AttentionPrincipal): Promise<AttentionItem[]> {
    const perTarget = await Promise.all(
      targetsOf(principal).map(async (target) => {
        const { items } = await this.table.query({ index: 'GSI5', pk: keys.attentionPk(target) });
        return items.map((i) => toItem(target, i));
      }),
    );
    return perTarget.flat().sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
  }

  async count(principal: AttentionPrincipal): Promise<number> {
    const counts = await Promise.all(targetsOf(principal).map((target) => this.table.count({ index: 'GSI5', pk: keys.attentionPk(target) })));
    return counts.reduce((a, b) => a + b, 0);
  }
}
