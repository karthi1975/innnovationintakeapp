import type { UpdateTypeRequest } from '@intake/shared/api/admin';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { updateType } from '../../usecases/admin/index.ts';
import { typeParams, updateTypeBody } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.types.update',
  schema: { params: typeParams, body: updateTypeBody },
  run: async ({ actor, deps, input }) => ok(await updateType(deps, actor, input.params.typeId, input.body as UpdateTypeRequest)),
});
