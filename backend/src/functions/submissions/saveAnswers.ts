import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { saveAnswers } from '../../usecases/submissions/index.ts';
import { idParams, version } from './schemas.ts';

const MAX_QUESTIONS_PER_SAVE = 50;

export const route = defineRoute({
  id: 'submissions.saveAnswers',
  schema: {
    params: idParams,
    body: z.object({
      viewId: z.string().min(1).max(100),
      answers: z
        .record(z.string().min(1).max(100), z.unknown())
        .refine((a) => Object.keys(a).length >= 1 && Object.keys(a).length <= MAX_QUESTIONS_PER_SAVE, `Send between 1 and ${MAX_QUESTIONS_PER_SAVE} answers at a time.`),
      commit: z.boolean().optional(),
      expectedVersion: version,
      reason: z.string().max(2000).optional(),
      answersAskAt: z.string().min(1).max(40).optional(),
    }),
  },
  run: async ({ actor, deps, input }) => ok(await saveAnswers(deps, actor, input.params.id, input.body)),
});
