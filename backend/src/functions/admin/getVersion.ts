import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getVersion } from '../../usecases/admin/index.ts';
import { versionParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.versions.get',
  schema: { params: versionParams },
  run: async ({ actor, deps, input }) => ok(await getVersion(deps, actor, input.params.typeId, input.params.version)),
});
