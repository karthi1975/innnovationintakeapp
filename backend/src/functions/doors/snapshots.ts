import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listSnapshots } from '../../usecases/doors/index.ts';
import { requirementParams } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.snapshots',
  schema: { params: requirementParams },
  run: async ({ actor, deps, input }) => ok(await listSnapshots(deps, actor, input.params.id, input.params.rid)),
});
