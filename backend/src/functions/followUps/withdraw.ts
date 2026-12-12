import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { withdrawFollowUp } from '../../usecases/followUps/index.ts';
import { followUpParams, withdrawBody } from './schemas.ts';

export const route = defineRoute({
  id: 'followUps.withdraw',
  schema: { params: followUpParams, body: withdrawBody },
  run: async ({ actor, deps, input }) => ok(await withdrawFollowUp(deps, actor, input.params.id, input.params.fid, input.body)),
});
