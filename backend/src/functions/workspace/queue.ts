import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listQueue } from '../../usecases/workspace/index.ts';
import { pageQuery } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.queue',
  schema: {
    params: z.object({ typeId: z.string().min(1).max(40), stage: z.string().min(1).max(60) }),
    query: z.object({ ...pageQuery, assignedToMe: z.enum(['true', 'false']).transform((v) => v === 'true').optional() }),
  },
  run: async ({ actor, deps, input }) => ok(await listQueue(deps, actor, input.params.typeId, input.params.stage, input.query)),
});
