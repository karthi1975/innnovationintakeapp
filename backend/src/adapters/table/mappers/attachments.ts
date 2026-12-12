// The attachment item (ARCH "Data model"): `SUB#<id> / ATT#<ulid>`, in no GSI. `ttl` is present only while uploading, so an
// abandoned upload expires; a finished record has no ttl.
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import type { TableItem } from '../ItemTable.ts';
import { brand, type MappedItem } from './brand.ts';
import { keys } from './keys.ts';

export function attachmentItem(r: AttachmentRecord): MappedItem<'attachment'> {
  const attrs: Record<string, unknown> = { ...r };
  if (r.status !== 'uploading') delete attrs['ttl'];
  for (const k of Object.keys(attrs)) if (attrs[k] === undefined) delete attrs[k];
  return brand('attachment', { ...keys.attachment(r.submissionId, r.id), ...attrs }, {});
}

export function attachmentFromItem(item: TableItem): AttachmentRecord {
  const { pk: _pk, sk: _sk, entity: _e, ...rest } = item;
  void _pk;
  void _sk;
  void _e;
  return rest as unknown as AttachmentRecord;
}
