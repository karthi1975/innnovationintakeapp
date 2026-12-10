import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getAiJob } from '../../usecases/ai/index.ts';
import { jobParams } from './schemas.ts';

export const route = defineRoute({
  id: 'ai.getJob',
  schema: { params: jobParams },
  run: async ({ actor, deps, input }) => ok(await getAiJob(deps, actor, input.params.id, input.params.jobId)),
});
