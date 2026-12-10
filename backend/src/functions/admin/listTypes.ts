import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listAdminTypes } from '../../usecases/admin/index.ts';

export const route = defineRoute({
  id: 'admin.types.list',
  run: async ({ actor, deps }) => ok(await listAdminTypes(deps, actor)),
});
