import type { CreateTypeRequest } from '@intake/shared/api/admin';
import { created } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { createType } from '../../usecases/admin/index.ts';
import { createTypeBody } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.types.create',
  schema: { body: createTypeBody },
  run: async ({ actor, deps, input }) => created(await createType(deps, actor, input.body as CreateTypeRequest)),
});
