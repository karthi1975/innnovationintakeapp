import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { retagAttachment } from '../../usecases/attachments/index.ts';
import { attachmentParams, retagBody } from './schemas.ts';

export const route = defineRoute({
  id: 'attachments.retag',
  schema: { params: attachmentParams, body: retagBody },
  run: async ({ actor, deps, input }) => ok(await retagAttachment(deps, actor, input.params.id, input.params.aid, input.body)),
});
