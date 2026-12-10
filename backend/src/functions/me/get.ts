import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getMe } from '../../usecases/me.ts';

export const route = defineRoute({
  id: 'me.get',
  run: async ({ actor, deps }) => ok(getMe(deps, actor)),
});
