import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { dismissKeptCheck } from '../../usecases/workspace/index.ts';

export const route = defineRoute({
  id: 'workspace.dismissKeptCheck',
  schema: { params: z.object({ id: z.string().min(1).max(64), questionId: z.string().min(1).max(120) }) },
  run: async ({ actor, deps, input }) => ok(await dismissKeptCheck(deps, actor, input.params.id, input.params.questionId)),
});
