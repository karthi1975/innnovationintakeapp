import { created } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { startAttachment } from '../../usecases/attachments/index.ts';
import { idParams, startBody } from './schemas.ts';

export const route = defineRoute({
  id: 'attachments.start',
  schema: { params: idParams, body: startBody },
  run: async ({ actor, deps, input }) => created(await startAttachment(deps, actor, input.params.id, input.body)),
});
