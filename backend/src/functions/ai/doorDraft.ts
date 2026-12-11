import { accepted } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { requestDoorDraft } from '../../usecases/ai/index.ts';
import { doorDraftParams } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.aiDraft',
  schema: { params: doorDraftParams },
  run: async ({ actor, deps, input }) => accepted(await requestDoorDraft(deps, actor, input.params.id, input.params.rid)),
});
