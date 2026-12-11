import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { waiveRequirement } from '../../usecases/doors/index.ts';
import { requirementParams, waiveBody } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.waive',
  schema: { params: requirementParams, body: waiveBody },
  run: async ({ actor, deps, input }) => ok(await waiveRequirement(deps, actor, input.params.id, input.params.rid, input.body)),
});
