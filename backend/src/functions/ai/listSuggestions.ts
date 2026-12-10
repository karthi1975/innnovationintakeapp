import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listAiSuggestions } from '../../usecases/ai/index.ts';
import { idParams } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'ai.listSuggestions',
  schema: { params: idParams },
  run: async ({ actor, deps, input }) => ok(await listAiSuggestions(deps, actor, input.params.id)),
});
