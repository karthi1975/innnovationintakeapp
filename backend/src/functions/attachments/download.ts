import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { downloadAttachment } from '../../usecases/attachments/index.ts';
import { attachmentParams } from './schemas.ts';

export const route = defineRoute({
  id: 'attachments.download',
  schema: { params: attachmentParams },
  run: async ({ actor, deps, input }) => ok(await downloadAttachment(deps, actor, input.params.id, input.params.aid)),
});
