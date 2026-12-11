import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { recordElsewhere } from '../../usecases/doors/index.ts';
import { recordedElsewhereBody, requirementParams } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.recordedElsewhere',
  schema: { params: requirementParams, body: recordedElsewhereBody },
  run: async ({ actor, deps, input }) => ok(await recordElsewhere(deps, actor, input.params.id, input.params.rid, input.body)),
});
