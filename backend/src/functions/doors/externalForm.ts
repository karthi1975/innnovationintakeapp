import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { updateExternalForm } from '../../usecases/doors/index.ts';
import { externalFormBody, requirementParams } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.externalForm',
  schema: { params: requirementParams, body: externalFormBody },
  run: async ({ actor, deps, input }) => ok(await updateExternalForm(deps, actor, input.params.id, input.params.rid, input.body)),
});
