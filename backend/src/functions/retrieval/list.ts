import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { similarRequests } from '../../usecases/retrieval/index.ts';
import { similarParams } from './schemas.ts';

export const route = defineRoute({
  id: 'similar.list',
  schema: { params: similarParams },
  run: async ({ actor, deps, input }) => ok(await similarRequests(deps, actor, input.params.id, { kind: 'staff' })),
});
