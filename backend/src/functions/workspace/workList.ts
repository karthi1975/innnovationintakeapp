import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listWork } from '../../usecases/workspace/index.ts';

export const route = defineRoute({
  id: 'workspace.workList',
  schema: {
    params: z.object({ typeId: z.string().min(1).max(40) }),
    query: z.object({ assignedToMe: z.enum(['true', 'false']).transform((v) => v === 'true').optional() }),
  },
  run: async ({ actor, deps, input }) => ok(await listWork(deps, actor, input.params.typeId, input.query)),
});
