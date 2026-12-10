import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getRoutingPreview } from '../../usecases/workspace/index.ts';
import { idParams } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.routingPreview',
  schema: { params: idParams },
  run: async ({ actor, deps, input }) => ok(await getRoutingPreview(deps, actor, input.params.id)),
});
