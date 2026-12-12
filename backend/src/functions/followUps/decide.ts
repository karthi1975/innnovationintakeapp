import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { decideFollowUp } from '../../usecases/followUps/index.ts';
import { decideBody, proposalParams } from './schemas.ts';

export const route = defineRoute({
  id: 'followUps.decide',
  schema: { params: proposalParams, body: decideBody },
  run: async ({ actor, deps, input }) => ok(await decideFollowUp(deps, actor, input.params.id, input.params.sid, input.body)),
});
