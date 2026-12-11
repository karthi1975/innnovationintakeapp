import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getDoors } from '../../usecases/doors/index.ts';
import { idParams } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.get',
  schema: { params: idParams },
  run: async ({ actor, deps, input }) => ok(await getDoors(deps, actor, input.params.id)),
});
