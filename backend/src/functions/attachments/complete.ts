import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { completeAttachment } from '../../usecases/attachments/index.ts';
import { attachmentParams } from './schemas.ts';

export const route = defineRoute({
  id: 'attachments.complete',
  schema: { params: attachmentParams },
  run: async ({ actor, deps, input }) => ok(await completeAttachment(deps, actor, input.params.id, input.params.aid)),
});
