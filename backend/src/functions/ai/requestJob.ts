import { accepted } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { requestAiJob } from '../../usecases/ai/index.ts';
import { idParams } from '../submissions/schemas.ts';
import { requestJobBody } from './schemas.ts';

export const route = defineRoute({
  id: 'ai.requestJob',
  schema: { params: idParams, body: requestJobBody },
  run: async ({ actor, deps, input }) => accepted(await requestAiJob(deps, actor, input.params.id, input.body)),
});
