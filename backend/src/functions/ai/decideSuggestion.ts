import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { decideSuggestion } from '../../usecases/ai/index.ts';
import { decideBody, suggestionParams } from './schemas.ts';

export const route = defineRoute({
  id: 'ai.decideSuggestion',
  schema: { params: suggestionParams, body: decideBody },
  run: async ({ actor, deps, input }) => ok(await decideSuggestion(deps, actor, input.params.id, input.params.sid, input.body)),
});
