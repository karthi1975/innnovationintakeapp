import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { runTransition } from '../../usecases/submissions/index.ts';
import { idParams, version } from './schemas.ts';

export const route = defineRoute({
  id: 'submissions.transition',
  schema: {
    params: idParams,
    body: z.object({
      transitionId: z.string().min(1).max(60),
      expectedVersion: version,
      reason: z.string().max(2000).optional(),
      answersAskAt: z.string().min(1).max(40).optional(),
      askedQuestionIds: z.array(z.string().min(1).max(100)).max(50).optional(),
      governanceBodyId: z.string().min(1).max(100).optional(),
      followUpIds: z.array(z.string().min(1).max(60)).max(20).optional(),
      keptChecks: z.array(z.object({ questionId: z.string().min(1).max(100), phrase: z.string().min(1).max(200) })).max(10).optional(),
    }),
  },
  run: async ({ actor, deps, input }) => ok(await runTransition(deps, actor, input.params.id, input.body)),
});
