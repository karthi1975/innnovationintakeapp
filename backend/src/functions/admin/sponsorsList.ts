import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listAdminSponsors } from '../../usecases/sponsors/index.ts';

export const route = defineRoute({
  id: 'admin.sponsors.list',
  run: async ({ actor, deps }) => ok(await listAdminSponsors(deps, actor)),
});
