import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listFollowUps } from '../../usecases/followUps/index.ts';
import { idParams } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'followUps.list',
  schema: { params: idParams },
  run: async ({ actor, deps, input }) => ok(await listFollowUps(deps, actor, input.params.id)),
});
