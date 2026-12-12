import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { editFollowUp } from '../../usecases/followUps/index.ts';
import { editBody, followUpParams } from './schemas.ts';

export const route = defineRoute({
  id: 'followUps.edit',
  schema: { params: followUpParams, body: editBody },
  run: async ({ actor, deps, input }) => ok(await editFollowUp(deps, actor, input.params.id, input.params.fid, input.body)),
});
