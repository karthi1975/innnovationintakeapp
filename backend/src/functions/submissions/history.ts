import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getHistory } from '../../usecases/submissions/index.ts';
import { idParams, pageQuery } from './schemas.ts';

export const route = defineRoute({
  id: 'submissions.history',
  schema: { params: idParams, query: z.object(pageQuery) },
  run: async ({ actor, deps, input }) => ok(await getHistory(deps, actor, input.params.id, input.query)),
});
