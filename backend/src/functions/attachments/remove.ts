import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { removeAttachment } from '../../usecases/attachments/index.ts';
import { attachmentParams, removeBody } from './schemas.ts';

export const route = defineRoute({
  id: 'attachments.remove',
  schema: { params: attachmentParams, body: removeBody },
  run: async ({ actor, deps, input }) => ok(await removeAttachment(deps, actor, input.params.id, input.params.aid, input.body)),
});
