import { z } from 'zod';
import { created } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { createDraft } from '../../usecases/submissions/index.ts';

export const route = defineRoute({
  id: 'submissions.create',
  schema: { body: z.object({ typeId: z.string().min(1).max(40), department: z.string().min(1).max(200).optional() }) },
  run: async ({ actor, deps, input }) => created(await createDraft(deps, actor, input.body)),
});
