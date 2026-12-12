import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listAttachments } from '../../usecases/attachments/index.ts';
import { idParams } from './schemas.ts';

export const route = defineRoute({
  id: 'attachments.list',
  schema: { params: idParams },
  run: async ({ actor, deps, input }) => ok(await listAttachments(deps, actor, input.params.id)),
});
