import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { unwaiveRequirement } from '../../usecases/doors/index.ts';
import { requirementParams, waiveBody } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.unwaive',
  schema: { params: requirementParams, body: waiveBody },
  run: async ({ actor, deps, input }) => ok(await unwaiveRequirement(deps, actor, input.params.id, input.params.rid, input.body)),
});
