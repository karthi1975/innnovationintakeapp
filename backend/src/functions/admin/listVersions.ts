import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listVersions } from '../../usecases/admin/index.ts';
import { typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.versions.list',
  schema: { params: typeParams },
  run: async ({ actor, deps, input }) => ok(await listVersions(deps, actor, input.params.typeId)),
});
