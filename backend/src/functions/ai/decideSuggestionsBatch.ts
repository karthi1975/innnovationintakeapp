import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { decideSuggestionsBatch } from '../../usecases/ai/index.ts';
import { idParams } from '../submissions/schemas.ts';
import { decideBatchBody } from './schemas.ts';

export const route = defineRoute({
  id: 'ai.decideSuggestionsBatch',
  schema: { params: idParams, body: decideBatchBody },
  run: async ({ actor, deps, input }) => ok(await decideSuggestionsBatch(deps, actor, input.params.id, input.body)),
});
