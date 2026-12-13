import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listSponsors } from '../../usecases/sponsors/index.ts';

export const route = defineRoute({
  id: 'sponsors.list',
  run: async ({ actor, deps }) => ok(await listSponsors(deps, actor)),
});
