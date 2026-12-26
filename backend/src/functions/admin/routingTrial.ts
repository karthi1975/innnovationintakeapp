import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { tryRouting } from '../../usecases/admin/index.ts';
import { typeParams } from './schemas.ts';

export const route = defineRoute({
  id: 'admin.draft.routingTrial',
  schema: { params: typeParams, query: z.object({ domain: z.string().min(1).max(120).optional() }) },
  run: async ({ actor, deps, input }) => ok(await tryRouting(deps, actor, input.params.typeId, input.query)),
});
