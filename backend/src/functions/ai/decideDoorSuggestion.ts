import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { decideDoorSuggestion } from '../../usecases/ai/index.ts';
import { decideDoorBody, doorSuggestionParams } from './schemas.ts';

export const route = defineRoute({
  id: 'doors.aiDecide',
  schema: { params: doorSuggestionParams, body: decideDoorBody },
  run: async ({ actor, deps, input }) => ok(await decideDoorSuggestion(deps, actor, input.params.id, input.params.rid, input.params.sid, input.body)),
});
