import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listTypes } from '../../usecases/types.ts';

export const route = defineRoute({
  id: 'types.list',
  run: async ({ actor, deps }) => ok(await listTypes(deps, actor)),
});
