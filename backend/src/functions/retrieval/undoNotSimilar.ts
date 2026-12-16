import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { dismissSimilar } from '../../usecases/retrieval/index.ts';
import { notSimilarBody, notSimilarParams } from './schemas.ts';

export const route = defineRoute({
  id: 'similar.undoNotSimilar',
  schema: { params: notSimilarParams, body: notSimilarBody },
  run: async ({ actor, deps, input }) => ok(await dismissSimilar(deps, actor, input.params.id, input.params.otherId, input.body?.domain, true)),
});
